/**
 * Supabase product source, using the Data API (PostgREST) directly with fetch.
 * No SDK needed, works in Expo Go. Configure with EXPO_PUBLIC_SUPABASE_URL and
 * EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (the publishable key is safe in the app; RLS protects the data).
 */

import type { LookupResult, Product, VerificationStatus } from '@/domain/product';
import type { OriginZone } from '@/engine/originClassifier';
import { timedFetch } from './timedFetch';

export interface SupabaseConfig {
  url: string;
  key: string;
}

// Expo inlines EXPO_PUBLIC_* only when read as literal process.env.NAME expressions.
const BUILD_ENV = {
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
};

export function readSupabaseConfig(env: Record<string, string | undefined> = BUILD_ENV): SupabaseConfig | null {
  const url = env.EXPO_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

/** Row shape of public.products. */
export interface ProductRow {
  gtin: string;
  name: string | null;
  brand: string | null;
  ingredients_text: string | null;
  ingredients_lang: string | null;
  origin_zone: Exclude<OriginZone, 'UNKNOWN'> | null;
  origin_country?: string | null;
  manufacturing_places_tags: string[] | null;
  origins_tags: string[] | null;
  traces_tags: string[] | null;
  allergens_tags: string[] | null;
  source: 'community' | 'openfoodfacts';
  verification_status: VerificationStatus;
  ocr_uncertain: boolean;
  ingredients_updated_at: string | null;
  image_path?: string | null;
}

export function mapProductRow(r: ProductRow): Product {
  return {
    gtin: r.gtin,
    name: r.name,
    brand: r.brand,
    ingredientsText: r.ingredients_text,
    ingredientsLang: r.ingredients_lang,
    manufacturingPlacesTags: r.manufacturing_places_tags ?? [],
    originsTags: r.origins_tags ?? [],
    countriesTags: [],
    tracesTags: r.traces_tags ?? [],
    allergensTags: r.allergens_tags ?? [],
    imageUrl: null,
    imagePath: r.image_path ?? null,
    originZone: r.origin_zone,
    originCountry: r.origin_country ?? null,
    source: 'supabase',
    verificationStatus: r.verification_status,
    ocrUncertain: r.ocr_uncertain,
    ingredientsUpdatedAt: r.ingredients_updated_at,
  };
}

const headers = (cfg: SupabaseConfig) => ({
  // New publishable keys are not JWTs: send them only in the apikey header.
  apikey: cfg.key,
  Accept: 'application/json',
  'Content-Type': 'application/json',
});

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSupabaseProduct(
  gtin: string,
  cfg: SupabaseConfig,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<LookupResult> {
  const { timeoutMs = 5000, fetchImpl = fetch } = opts;
  try {
    return await withTimeout(timeoutMs, async (signal) => {
      const res = await fetchImpl(`${cfg.url}/rest/v1/products?gtin=eq.${encodeURIComponent(gtin)}&select=*&limit=1`, {
        headers: headers(cfg),
        signal,
      });
      if (!res.ok) return { status: 'error', gtin, message: `HTTP ${res.status}` } as const;
      const rows = (await res.json()) as ProductRow[];
      return rows.length
        ? ({ status: 'found', product: mapProductRow(rows[0]) } as const)
        : ({ status: 'not_found', gtin } as const);
    });
  } catch {
    return { status: 'error', gtin, message: 'Verkkovirhe' };
  }
}

export interface CorrectionSubmission {
  gtin: string;
  name: string | null;
  /** null = only the origin is corrected. */
  ingredientsText: string | null;
  originZone: Exclude<OriginZone, 'UNKNOWN'> | null;
  originCountry: string | null;
  /** The user read the text through and confirmed it. */
  userConfirmed: boolean;
  ocrUncertain: boolean;
}

/**
 * Sends a correction to the review queue (public.submit_correction). It is visible only to
 * the sender until an admin approves it. Needs a signed-in (anonymous) user's access token.
 */
export async function submitCorrection(
  s: CorrectionSubmission,
  cfg: SupabaseConfig,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: true; id: number } | { ok: false; message: string; retry: boolean }> {
  try {
    const res = await timedFetch(fetchImpl)(`${cfg.url}/rest/v1/rpc/submit_correction`, {
      method: 'POST',
      headers: { ...headers(cfg), Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({
        p_gtin: s.gtin,
        p_name: s.name,
        p_ingredients_text: s.ingredientsText,
        p_origin_zone: s.originZone,
        p_origin_country: s.originCountry,
        p_user_confirmed: s.userConfirmed,
        p_ocr_uncertain: s.ocrUncertain,
      }),
    });
    // 4xx other than auth/rate errors means the data itself was refused: don't retry forever.
    if (!res.ok)
      return {
        ok: false,
        message: `HTTP ${res.status}`,
        retry: res.status >= 500 || [401, 403, 429].includes(res.status),
      };
    return { ok: true, id: Number(await res.json()) };
  } catch {
    return { ok: false, message: 'Verkkovirhe', retry: true };
  }
}

export interface OwnSubmissionRow {
  id: number;
  gtin: string;
  status: 'pending' | 'approved' | 'rejected';
  reject_reason: string | null;
}

/**
 * The signed-in user's own submissions (RLS returns only their rows). Approved rows are detached
 * from the user on approval, so they no longer appear here: a sent id that is missing = approved.
 */
export async function fetchOwnSubmissions(
  cfg: SupabaseConfig,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OwnSubmissionRow[] | null> {
  try {
    const res = await timedFetch(fetchImpl)(
      `${cfg.url}/rest/v1/submissions?select=id,gtin,status,reject_reason&order=id.desc&limit=1000`,
      { headers: { ...headers(cfg), Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) return null;
    return (await res.json()) as OwnSubmissionRow[];
  } catch {
    return null;
  }
}

/** Withdraws the user's not yet reviewed corrections of one product. */
export async function withdrawOwnPending(
  gtin: string,
  cfg: SupabaseConfig,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await timedFetch(fetchImpl)(
      `${cfg.url}/rest/v1/submissions?gtin=eq.${encodeURIComponent(gtin)}&status=eq.pending`,
      { method: 'DELETE', headers: { ...headers(cfg), Authorization: `Bearer ${accessToken}` } },
    );
    return res.ok;
  } catch {
    return false;
  }
}
