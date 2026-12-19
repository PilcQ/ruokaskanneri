/**
 * Product lookup chain. Phase 2: Open Food Facts only.
 * Phase 3 will insert the Supabase source first: Supabase -> Open Food Facts -> not found.
 */

import type { LookupResult } from '@/domain/product';

import { fetchOpenFoodFacts } from './openFoodFacts';

export type ProductSourceFn = (gtin: string) => Promise<LookupResult>;

export const DEFAULT_SOURCES: ProductSourceFn[] = [(gtin) => fetchOpenFoodFacts(gtin)];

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
  return firstFound ?? lastError ?? { status: 'not_found', gtin };
}
