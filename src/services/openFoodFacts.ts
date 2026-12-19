/**
 * Open Food Facts API v2 client.
 * https://world.openfoodfacts.org/api/v2/product/{barcode}.json
 */

import { APP_NAME } from '@/constants/app';
import type { LookupResult, Product } from '@/domain/product';

const BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';

const FIELDS = [
  'code',
  'product_name_fi',
  'product_name',
  'brands',
  'ingredients_text_fi',
  'ingredients_text',
  'lang',
  'countries_tags',
  'origins_tags',
  'manufacturing_places_tags',
  'traces_tags',
  'allergens_tags',
  'image_front_url',
  'image_front_small_url',
  'last_modified_t',
].join(',');

/** OFF asks API clients to identify themselves with an app name and version. */
const USER_AGENT = `${APP_NAME.replace(/\s+/g, '')}/1.0 (React Native)`;

interface OffProduct {
  code?: string;
  product_name_fi?: string;
  product_name?: string;
  brands?: string;
  ingredients_text_fi?: string;
  ingredients_text?: string;
  lang?: string;
  countries_tags?: string[];
  origins_tags?: string[];
  manufacturing_places_tags?: string[];
  traces_tags?: string[];
  allergens_tags?: string[];
  image_front_url?: string;
  image_front_small_url?: string;
  last_modified_t?: number;
}

interface OffResponse {
  status?: number;
  product?: OffProduct;
}

const nonEmpty = (s: string | undefined | null): string | null => {
  const v = (s ?? '').trim();
  return v.length > 0 ? v : null;
};

/** OFF marks allergens as _vehnä_; drop the markers so the text reads naturally. */
export function cleanIngredientsText(text: string | null): string | null {
  if (!text) return null;
  return text.replace(/_/g, '').replace(/[ \t]+/g, ' ').trim();
}

export function mapOffProduct(gtin: string, p: OffProduct): Product {
  const fi = nonEmpty(p.ingredients_text_fi);
  const fallback = nonEmpty(p.ingredients_text);
  return {
    gtin,
    name: nonEmpty(p.product_name_fi) ?? nonEmpty(p.product_name),
    brand: nonEmpty(p.brands),
    ingredientsText: cleanIngredientsText(fi ?? fallback),
    ingredientsLang: fi ? 'fi' : fallback ? (p.lang ?? null) : null,
    manufacturingPlacesTags: p.manufacturing_places_tags ?? [],
    originsTags: p.origins_tags ?? [],
    countriesTags: p.countries_tags ?? [],
    tracesTags: p.traces_tags ?? [],
    allergensTags: p.allergens_tags ?? [],
    // The 400 px front photo is sharp on phone screens; the small one is only 200 px.
    imageUrl: nonEmpty(p.image_front_url) ?? nonEmpty(p.image_front_small_url),
    source: 'openfoodfacts',
    verificationStatus: 'external',
    ocrUncertain: false,
    ingredientsUpdatedAt: p.last_modified_t ? new Date(p.last_modified_t * 1000).toISOString() : null,
  };
}

export async function fetchOpenFoodFacts(
  gtin: string,
  opts: { timeoutMs?: number; fetchImpl?: typeof fetch } = {},
): Promise<LookupResult> {
  const { timeoutMs = 8000, fetchImpl = fetch } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${BASE_URL}/${encodeURIComponent(gtin)}.json?fields=${FIELDS}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 404) return { status: 'not_found', gtin };
    if (!res.ok) return { status: 'error', gtin, message: `HTTP ${res.status}` };
    const body = (await res.json()) as OffResponse;
    if (body.status !== 1 || !body.product) return { status: 'not_found', gtin };
    return { status: 'found', product: mapOffProduct(gtin, body.product) };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { status: 'error', gtin, message: aborted ? 'Aikakatkaisu' : 'Verkkovirhe' };
  } finally {
    clearTimeout(timer);
  }
}
