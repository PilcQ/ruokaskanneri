/**
 * Product lookup chain: Supabase (community data) -> Open Food Facts -> not found.
 * Supabase is skipped when it is not configured, so the app also runs without a backend.
 */

import type { LookupResult } from '@/domain/product';

import { fetchOpenFoodFacts } from './openFoodFacts';
import { fetchSupabaseProduct, readSupabaseConfig } from './supabaseProducts';

export type ProductSourceFn = (gtin: string) => Promise<LookupResult>;

export function buildDefaultSources(): ProductSourceFn[] {
  const cfg = readSupabaseConfig();
  const sources: ProductSourceFn[] = [];
  if (cfg) sources.push((gtin) => fetchSupabaseProduct(gtin, cfg));
  sources.push((gtin) => fetchOpenFoodFacts(gtin));
  return sources;
}

export const DEFAULT_SOURCES: ProductSourceFn[] = buildDefaultSources();

/**
 * Tries each source in order. A product without Finnish/any ingredient text is still
 * returned (the UI then offers the photo / manual path) unless a later source has text.
 */
export async function lookupProduct(gtin: string, sources = DEFAULT_SOURCES): Promise<LookupResult> {
  let firstFound: LookupResult | null = null;
  let lastError: LookupResult | null = null;
  for (const source of sources) {
    const r = await source(gtin);
    if (r.status === 'found') {
      if (r.product.ingredientsText) return r;
      firstFound ??= r;
    } else if (r.status === 'error') {
      lastError = r;
    }
  }
  if (firstFound) return firstFound;
  // If any source failed we can't claim the product is unknown: show the error with retry and manual entry.
  return lastError ?? { status: 'not_found', gtin };
}
