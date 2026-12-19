/**
 * Client for the ocr-transcribe Supabase Edge Function (tier 2 of the label reader).
 * Sends the publishable key in the apikey header only (new-style keys are not JWTs).
 */

import type { SupabaseConfig } from '@/services/supabaseProducts';

export interface VisionTranscription {
  text: string;
  isUncertain: boolean;
  uncertainWords: string[];
  ingredientListFound: boolean;
}

export type VisionErrorCode = 'LIMIT' | 'NETWORK' | 'REJECTED' | 'SERVER';

export class VisionError extends Error {
  constructor(
    public readonly code: VisionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'VisionError';
  }
}

export interface VisionImage {
  base64: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export async function transcribeWithVision(
  image: VisionImage,
  config: SupabaseConfig,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 90_000,
): Promise<VisionTranscription> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetchImpl(`${config.url}/functions/v1/ocr-transcribe`, {
      method: 'POST',
      headers: { apikey: config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: image.base64, media_type: image.mimeType }),
      signal: controller.signal,
    });
  } catch (e) {
    throw new VisionError('NETWORK', e instanceof Error ? e.message : String(e));
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) throw new VisionError('LIMIT', 'Daily limit reached');
  if (res.status === 413 || res.status === 422 || res.status === 400) {
    throw new VisionError('REJECTED', `HTTP ${res.status}`);
  }
  if (!res.ok) throw new VisionError('SERVER', `HTTP ${res.status}`);

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new VisionError('SERVER', 'Invalid JSON');
  }
  return parseVisionResponse(body);
}

export function parseVisionResponse(body: unknown): VisionTranscription {
  const o = (body ?? {}) as Record<string, unknown>;
  if (typeof o.text !== 'string' || typeof o.is_uncertain !== 'boolean') {
    throw new VisionError('SERVER', 'Unexpected response');
  }
  const text = o.text.trim();
  const words = Array.isArray(o.uncertain_words) ? o.uncertain_words.filter((w): w is string => typeof w === 'string' && w.trim().length > 0 && !/^\[EPÄSELVÄ\]$/i.test(w.trim())) : [];
  const found = typeof o.ingredient_list_found === 'boolean' ? o.ingredient_list_found : text.length > 0;
  return {
    text,
    // Belt and braces: the app re-derives the flag from the text as well.
    isUncertain: o.is_uncertain || !found || text.length === 0 || /\[EPÄSELVÄ\]/i.test(text),
    uncertainWords: words,
    ingredientListFound: found,
  };
}
