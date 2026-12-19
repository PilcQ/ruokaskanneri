import type { Product } from '@/domain/product';

import { lookupProductWithCache, MAX_CACHED_PRODUCTS, readCachedProduct, saveCachedProduct, type KeyValueStore } from '../productCache';

// jest.mock is hoisted above the imports by babel-jest.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
  };
}

const product = (gtin: string): Product => ({
  gtin,
  name: 'Ruisleipä',
  brand: null,
  ingredientsText: 'ruisjauho, vesi, suola',
  ingredientsLang: 'fi',
  manufacturingPlacesTags: [],
  originsTags: [],
  countriesTags: [],
  tracesTags: [],
  allergensTags: [],
  imageUrl: null,
  source: 'openfoodfacts',
  verificationStatus: 'external',
  ocrUncertain: false,
  ingredientsUpdatedAt: null,
});

const GTIN = '6412345678907';

describe('lookupProductWithCache', () => {
  it('saves a found product and serves it when the network fails', async () => {
    const store = memoryStore();
    const ok = await lookupProductWithCache(GTIN, [async () => ({ status: 'found', product: product(GTIN) })], store);
    expect(ok.status).toBe('found');
    expect(ok.cachedAt).toBeUndefined();

    const offline = await lookupProductWithCache(GTIN, [async () => ({ status: 'error', gtin: GTIN, message: 'Verkkovirhe' })], store);
    expect(offline.status).toBe('found');
    expect(offline.cachedAt).toEqual(expect.any(String));
  });

  it('returns the error when nothing is cached', async () => {
    const r = await lookupProductWithCache(GTIN, [async () => ({ status: 'error', gtin: GTIN, message: 'x' })], memoryStore());
    expect(r.status).toBe('error');
  });

  it('never replaces "not found" with a cached copy', async () => {
    const store = memoryStore();
    await saveCachedProduct(product(GTIN), store);
    const r = await lookupProductWithCache(GTIN, [async () => ({ status: 'not_found', gtin: GTIN })], store);
    expect(r.status).toBe('not_found');
  });

  it('does not cache products without ingredient text', async () => {
    const store = memoryStore();
    await lookupProductWithCache(GTIN, [async () => ({ status: 'found', product: { ...product(GTIN), ingredientsText: null } })], store);
    expect(await readCachedProduct(GTIN, store)).toBeNull();
  });

  it('keeps only the newest entries', async () => {
    const store = memoryStore();
    for (let i = 0; i < MAX_CACHED_PRODUCTS + 5; i++) {
      await saveCachedProduct(product(String(i)), store, new Date(2026, 0, 1, 0, 0, i));
    }
    expect(await readCachedProduct('0', store)).toBeNull();
    expect(await readCachedProduct(String(MAX_CACHED_PRODUCTS + 4), store)).not.toBeNull();
  });

  it('survives a corrupted cache', async () => {
    const store = memoryStore();
    store.data.set('ruokaskanneri/productCache/v1', '{not json');
    expect(await readCachedProduct(GTIN, store)).toBeNull();
  });
});
