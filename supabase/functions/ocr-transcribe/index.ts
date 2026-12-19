// Supabase Edge Function: ocr-transcribe
//
// Tier 2 of the ingredient-label reader. The app sends a photo of the ingredient list only when
// the on-device reader fails or is unsure. This function asks a vision model for a strict,
// word-for-word transcription. It never decides whether a food is safe: the app's rule engine
// does that, and text from this function is always treated as a photo read.
//
// Secrets (Dashboard → Edge Functions → Secrets):
//   ANTHROPIC_API_KEY             required
//   OCR_MODEL                     optional, default claude-opus-5-5
//   OCR_DAILY_LIMIT_PER_CLIENT    optional, default 30 photos per client per day
//   OCR_DAILY_LIMIT_TOTAL         optional, default 500 photos per day for the whole service
// SUPABASE_URL, SUPABASE_PUBLISHABLE_KEYS and SUPABASE_SECRET_KEYS are provided by the platform.
//
// Deploy with JWT verification OFF (the app sends the publishable key in the apikey header,
// which this function checks itself):  supabase functions deploy ocr-transcribe --no-verify-jwt
//
// Single file on purpose, so it can also be pasted into the Dashboard editor.

import Anthropic from 'npm:@anthropic-ai/sdk@^1.22.0';

const MAX_BASE64_CHARS = 6_500_000; // ≈ 4.8 MB image; the model accepts at most 5 MB per image
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type MediaType = (typeof MEDIA_TYPES)[number];

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SYSTEM_PROMPT = `You transcribe the ingredient list in a photo of a food package for a food-allergy safety app. People with severe allergies rely on your transcription being exact.

Rules:
1. Copy only text that is printed in the image, exactly as printed. Never add, complete, correct, translate, reorder or summarise words. Keep the original language, spelling, capital letters, punctuation, percentages, parentheses and E-codes.
2. If a word or any part of a word is not clearly readable (blur, glare, a fold, too small, or cut off at the edge of the photo), write [EPÄSELVÄ] in its place. Never guess a plausible word, even when the context strongly suggests one: a wrong word is far more dangerous than [EPÄSELVÄ]. Letters that are easily confused (ä/a, ö/o, rn/m, l/I, 0/O) count as unclear unless they are sharp.
3. Transcribe the ingredient list, which usually starts with "Ainesosat", "Ingredienser", "Ingredients" or "Zutaten", together with the allergy statements that belong to it, such as "Voi sisältää…", "Saattaa sisältää…" or "Kan innehålla…". If the list is printed in several languages, transcribe only the Finnish one; if there is no Finnish list, the Swedish one; otherwise the one that is printed. Leave out nutrition tables, storage and cooking instructions, addresses and marketing text.
4. If the list continues past the edge of the photo, end the text with [EPÄSELVÄ].
5. Set is_uncertain to true if you wrote [EPÄSELVÄ] anywhere, if any character could plausibly be a different one, or if the photo does not show the complete ingredient list. List every word you were unsure of, as you wrote it, in uncertain_words.
6. If no ingredient list is visible, return an empty text, ingredient_list_found false and is_uncertain true.`;

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'The ingredient list, transcribed exactly, with [EPÄSELVÄ] for unreadable parts.' },
    is_uncertain: { type: 'boolean' },
    uncertain_words: { type: 'array', items: { type: 'string' } },
    ingredient_list_found: { type: 'boolean' },
  },
  required: ['text', 'is_uncertain', 'uncertain_words', 'ingredient_list_found'],
  additionalProperties: false,
} as const;

interface Transcription {
  text: string;
  is_uncertain: boolean;
  uncertain_words: string[];
  ingredient_list_found: boolean;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function keysFromEnv(name: string): string[] {
  const raw = Deno.env.get(name);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return Object.values(parsed).filter((v): v is string => typeof v === 'string');
  } catch {
    // a single key, not a JSON map
  }
  return [raw];
}

function isAllowedClientKey(key: string | null): boolean {
  if (!key) return false;
  const allowed = [...keysFromEnv('SUPABASE_PUBLISHABLE_KEYS'), ...keysFromEnv('SUPABASE_ANON_KEY')];
  return allowed.includes(key);
}

async function sha256Hex(s: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function intFromEnv(name: string, fallback: number): number {
  const n = Number.parseInt(Deno.env.get(name) ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Takes one daily slot from a bucket via the ocr_quota_take database function. */
async function takeQuota(bucket: string, limit: number): Promise<boolean> {
  const url = Deno.env.get('SUPABASE_URL');
  const secret = keysFromEnv('SUPABASE_SECRET_KEYS')[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !secret) throw new Error('quota: SUPABASE_URL or secret key missing');
  const res = await fetch(`${url}/rest/v1/rpc/ocr_quota_take`, {
    method: 'POST',
    // New-style keys go in the apikey header only.
    headers: { apikey: secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_bucket: bucket, p_limit: limit }),
  });
  if (!res.ok) throw new Error(`quota: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()) === true;
}

function isTranscription(v: unknown): v is Transcription {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.text === 'string' &&
    typeof o.is_uncertain === 'boolean' &&
    typeof o.ingredient_list_found === 'boolean' &&
    Array.isArray(o.uncertain_words) &&
    o.uncertain_words.every((w) => typeof w === 'string')
  );
}

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  if (!isAllowedClientKey(req.headers.get('apikey'))) return json(401, { error: 'unauthorized' });

  let body: { image_base64?: unknown; media_type?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }
  const image = typeof body.image_base64 === 'string' ? body.image_base64.replace(/^data:[^,]*,/, '') : '';
  const mediaType = body.media_type as MediaType;
  if (!image || !MEDIA_TYPES.includes(mediaType)) return json(400, { error: 'invalid_image' });
  if (image.length > MAX_BASE64_CHARS) return json(413, { error: 'image_too_large' });

  // Rate limits: per client (hashed IP, no raw IPs stored) and for the whole service.
  try {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
    const client = `client:${(await sha256Hex(ip)).slice(0, 32)}`;
    if (!(await takeQuota(client, intFromEnv('OCR_DAILY_LIMIT_PER_CLIENT', 30)))) {
      return json(429, { error: 'daily_limit_client' });
    }
    if (!(await takeQuota('total', intFromEnv('OCR_DAILY_LIMIT_TOTAL', 500)))) {
      return json(429, { error: 'daily_limit_total' });
    }
  } catch (e) {
    console.error(e);
    return json(503, { error: 'quota_unavailable' }); // fail closed: never spend without a limit
  }

  const started = Date.now();
  // Diagnostics only: sizes, flags and counts. Never the image or the transcribed text.
  const logResult = (fields: Record<string, unknown>) =>
    console.log(JSON.stringify({ event: 'ocr_result', ms: Date.now() - started, image_chars: image.length, ...fields }));

  try {
    const response = await anthropic.beta.messages.create({
      model: Deno.env.get('OCR_MODEL') ?? 'claude-opus-5-5',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      // On a policy decline the API re-runs the request on a fallback model inside the same call.
      fallbacks: 'default',
      // This model takes no temperature parameter; exactness comes from the strict prompt,
      // the fixed output schema and the app treating every cloud read as a photo read.
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: OUTPUT_SCHEMA },
      },
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
            { type: 'text', text: 'Transcribe the ingredient list in this photo according to the rules.' },
          ],
        },
      ],
    });

    const usage = { model: response.model, stop: response.stop_reason, in_tokens: response.usage.input_tokens, out_tokens: response.usage.output_tokens };
    if (response.stop_reason === 'refusal') {
      logResult({ ...usage, outcome: 'refused' });
      return json(422, { error: 'refused' });
    }
    if (response.stop_reason === 'max_tokens') {
      logResult({ ...usage, outcome: 'too_long' });
      return json(422, { error: 'too_long' });
    }

    let rawText = '';
    for (const block of response.content) {
      if (block.type === 'text') rawText += block.text;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      logResult({ ...usage, outcome: 'bad_json' });
      return json(502, { error: 'bad_model_output' });
    }
    if (!isTranscription(parsed)) {
      logResult({ ...usage, outcome: 'bad_shape' });
      return json(502, { error: 'bad_model_output' });
    }

    const text = parsed.text.trim();
    // Never trust the flag alone: any marker, empty text or missing list means uncertain.
    const isUncertain =
      parsed.is_uncertain || !parsed.ingredient_list_found || text.length === 0 || /\[EPÄSELVÄ\]/i.test(text);

    logResult({
      ...usage,
      outcome: 'ok',
      text_chars: text.length,
      markers: (text.match(/\[EPÄSELVÄ\]/gi) ?? []).length,
      uncertain_words: parsed.uncertain_words.length,
      model_flag_uncertain: parsed.is_uncertain,
      list_found: parsed.ingredient_list_found,
    });

    return json(200, {
      text,
      is_uncertain: isUncertain,
      uncertain_words: parsed.uncertain_words.slice(0, 50),
      ingredient_list_found: parsed.ingredient_list_found,
    });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json(429, { error: 'upstream_busy' });
    if (e instanceof Anthropic.APIError) {
      console.error('Anthropic API error', e.status, e.message);
      return json(502, { error: 'upstream_error' });
    }
    console.error(e);
    return json(500, { error: 'internal' });
  }
});
