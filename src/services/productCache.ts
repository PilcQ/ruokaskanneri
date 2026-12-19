/**
 * Offline cache for looked-up products. Store Wi-Fi and basements are often patchy:
 * a product the user has already checked must still open when the network drops.
 * The cache is only a fallback; a fresh network answer always wins.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { LookupResult, Product } from '@/domain/product';

import { lookupProduct, type ProductSourceFn, DEFAULT_SOURCES } from './productRepository';

const KEY = 'ruokaskanneri/productCache/v1';
export const MAX_CACHED_PRODUCTS = 200;

export interface CachedProduct {
  product: Product;
  cachedAt: string;
}

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem?(key: string): Promise<void>;
}

type CacheMap = Record<string, CachedProduct>;

async function readAll(store: KeyValueStore): Promise<CacheMap> {
  try {
    const raw = await store.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as CacheMap) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveCachedProduct(product: Product, store: KeyValueStore = AsyncStorage, now = new Date()) {
  const all = await readAll(store);
  all[product.gtin] = { product, cachedAt: now.toISOString() };
  // Keep the newest entries only.
  const trimmed = Object.entries(all)
    .sort((a, b) => b[1].cachedAt.localeCompare(a[1].cachedAt))
    .slice(0, MAX_CACHED_PRODUCTS);
  await store.setItem(KEY, JSON.stringify(Object.fromEntries(trimmed))).catch(() => {});
}

export async function readCachedProduct(gtin: string, store: KeyValueStore = AsyncStorage) {
  const all = await readAll(store);
  return all[gtin] ?? null;
}

export type CachedLookupResult = LookupResult & { cachedAt?: string };

/**
 * Network first. On a network error, falls back to the last saved copy and marks it with cachedAt
 * so the UI can say the data may be out of date. "Not found" is never replaced by a cached copy.
 */
export async function lookupProductWithCache(
  gtin: string,
  sources: ProductSourceFn[] = DEFAULT_SOURCES,
  store: KeyValueStore = AsyncStorage,
): Promise<CachedLookupResult> {
  const result = await lookupProduct(gtin, sources);
  if (result.status === 'found') {
    if (result.product.ingredientsText) await saveCachedProduct(result.product, store);
    return result;
  }
  if (result.status === 'error') {
    const cached = await readCachedProduct(gtin, store);
    if (cached) return { status: 'found', product: cached.product, cachedAt: cached.cachedAt };
  }
  return result;
}
