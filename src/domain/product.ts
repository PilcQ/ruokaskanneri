/**
 * Product model shared by all data sources (Open Food Facts now, Supabase in phase 3).
 */

export type VerificationStatus =
  | 'external' // from Open Food Facts, not reviewed by our users
  | 'community_verified' // user confirmed the text
  | 'community_ocr_unverified'; // read from a photo, not confirmed

export type ProductSource = 'openfoodfacts' | 'supabase' | 'manual';

export interface Product {
  gtin: string;
  name: string | null;
  brand: string | null;
  ingredientsText: string | null;
  /** Language of ingredientsText ('fi' preferred). */
  ingredientsLang: string | null;
  manufacturingPlacesTags: string[];
  originsTags: string[];
  countriesTags: string[];
  tracesTags: string[];
  allergensTags: string[];
  imageUrl: string | null;
  /** Manual origin quick pick saved by the community (FINLAND | NORDIC | EUROPE | WORLD). */
  originZone?: 'FINLAND' | 'NORDIC' | 'EUROPE' | 'WORLD' | null;
  /** Country picked by a user (ISO 3166-1 alpha-2). */
  originCountry?: string | null;
  /** Set when the user's own, not yet reviewed correction is shown. */
  ownCorrection?: { savedAt: string; fields: ('ingredients' | 'origin')[] };
  /** Set when a group member's not yet reviewed correction is shown (for fields the user didn't correct). */
  groupCorrection?: { fields: ('ingredients' | 'origin')[]; by: string | null };
  /** Approved user photo (storage path in bucket product-photos), used when imageUrl is missing. */
  imagePath?: string | null;
  /** Photo to show when the databases have none: the user's own, the group's or an approved one. */
  userPhoto?: { dataUri: string | null; path: string | null; scope?: 'own' | 'group'; by?: string | null };
  source: ProductSource;
  verificationStatus: VerificationStatus;
  /** True if any part of the text was uncertain when read from a photo. */
  ocrUncertain: boolean;
  /** ISO timestamp of the last known ingredient update, for "old recipe data" warnings. */
  ingredientsUpdatedAt: string | null;
}

export type LookupResult =
  | { status: 'found'; product: Product }
  | { status: 'not_found'; gtin: string }
  | { status: 'error'; gtin: string; message: string };

/** Data older than this triggers a "check the package" note. */
export const STALE_INGREDIENTS_DAYS = 365;

export function isIngredientsStale(p: Product, now = new Date()): boolean {
  if (!p.ingredientsUpdatedAt) return false;
  const ageMs = now.getTime() - new Date(p.ingredientsUpdatedAt).getTime();
  return ageMs > STALE_INGREDIENTS_DAYS * 24 * 3600 * 1000;
}
