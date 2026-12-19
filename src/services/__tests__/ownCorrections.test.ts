import type { Product } from '@/domain/product';

import {
  applyOwnCorrection,
  lookupProductForUser,
  readOwnCorrection,
  saveOwnCorrection,
  sendPendingCorrections,
} from '../ownCorrections';
import type { CorrectionSubmission } from '../supabaseProducts';

// jest.mock is hoisted above the imports by babel-jest.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

function memStore() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      data.set(k, v);
    },
  };
}

const GTIN = '6412345678907';
const sub = (over: Partial<CorrectionSubmission> = {}): CorrectionSubmission => ({
  gtin: GTIN,
  name: null,
  ingredientsText: 'ruisjauho, vesi, suola',
  originZone: null,
  originCountry: null,
  userConfirmed: true,
  ocrUncertain: false,
  ...over,
});

const offProduct: Product = {
  gtin: GTIN,
  name: 'Ruisleipä',
  brand: 'Leipomo',
  ingredientsText: 'vehnäjauho, vesi',
  ingredientsLang: 'fi',
  manufacturingPlacesTags: ['en:germany'],
  originsTags: [],
  countriesTags: ['en:finland'],
  tracesTags: ['en:nuts'],
  allergensTags: ['en:gluten'],
  imageUrl: null,
  source: 'openfoodfacts',
  verificationStatus: 'external',
  ocrUncertain: false,
  ingredientsUpdatedAt: null,
};

describe('Omat korjaukset', () => {
  it('oma ainesosakorjaus näkyy tietokannan tiedon päällä ja merkitään omaksi', async () => {
    const store = memStore();
    await saveOwnCorrection(sub(), store, new Date('2026-12-19T10:00:00Z'));
    const r = await lookupProductForUser(GTIN, {
      store,
      sources: [async () => ({ status: 'found', product: offProduct })],
    });
    expect(r.status).toBe('found');
    if (r.status !== 'found') return;
    expect(r.product.ingredientsText).toBe('ruisjauho, vesi, suola');
    expect(r.product.name).toBe('Ruisleipä');
    expect(r.product.allergensTags).toEqual([]);
    expect(r.product.ownCorrection).toEqual({ savedAt: '2026-12-19T10:00:00.000Z', fields: ['ingredients'] });
    // origin from the database is kept when only ingredients were corrected
    expect(r.product.manufacturingPlacesTags).toEqual(['en:germany']);
  });

  it('pelkkä alkuperäkorjaus säilyttää aiemman ainesosakorjauksen', async () => {
    const store = memStore();
    await saveOwnCorrection(sub(), store);
    await saveOwnCorrection(sub({ ingredientsText: null, originZone: 'EUROPE', originCountry: 'DE' }), store);
    const c = await readOwnCorrection(GTIN, store);
    expect(c).toMatchObject({ ingredientsText: 'ruisjauho, vesi, suola', originZone: 'EUROPE', originCountry: 'DE' });
  });

  it('tuntematon tuote saa tiedot omasta korjauksesta', () => {
    const r = applyOwnCorrection({ status: 'not_found', gtin: GTIN }, {
      ...sub({ name: 'Oma nimi' }),
      savedAt: '2026-12-19T10:00:00Z',
    });
    expect(r).toMatchObject({ status: 'found', product: { name: 'Oma nimi', ingredientsText: 'ruisjauho, vesi, suola' } });
  });

  it('ilman omaa korjausta tulos ei muutu', () => {
    const res = { status: 'found' as const, product: offProduct };
    expect(applyOwnCorrection(res, null)).toBe(res);
  });

  it('lähetysjono: onnistuneet poistuvat, verkkovirhe jättää loput jonoon', async () => {
    const store = memStore();
    await saveOwnCorrection(sub(), store);
    await saveOwnCorrection(sub({ ingredientsText: null, originZone: 'FINLAND', originCountry: 'FI' }), store);
    const cfg = { url: 'https://x.supabase.co', key: 'k' };
    const submit = jest
      .fn()
      .mockResolvedValueOnce({ ok: true, id: 1 })
      .mockResolvedValueOnce({ ok: false, message: 'Verkkovirhe', retry: true });
    const r1 = await sendPendingCorrections({ cfg, store, getToken: async () => 't', submit });
    expect(r1).toEqual({ sent: 1, pending: 1 });
    expect(submit.mock.calls[0][2]).toBe('t');

    const submit2 = jest.fn().mockResolvedValue({ ok: true, id: 2 });
    expect(await sendPendingCorrections({ cfg, store, getToken: async () => 't', submit: submit2 })).toEqual({
      sent: 1,
      pending: 0,
    });
    expect(submit2.mock.calls[0][0]).toMatchObject({ originCountry: 'FI' });
  });

  it('ilman kirjautumista mitään ei lähetetä eikä jono tyhjene', async () => {
    const store = memStore();
    await saveOwnCorrection(sub(), store);
    const submit = jest.fn();
    const r = await sendPendingCorrections({ cfg: { url: 'u', key: 'k' }, store, getToken: async () => null, submit });
    expect(r).toEqual({ sent: 0, pending: 1 });
    expect(submit).not.toHaveBeenCalled();
  });

  it('palvelimen hylkäämä korjaus poistuu jonosta mutta jää paikallisesti näkyviin', async () => {
    const store = memStore();
    await saveOwnCorrection(sub(), store);
    const submit = jest.fn().mockResolvedValue({ ok: false, message: 'HTTP 400', retry: false });
    expect(await sendPendingCorrections({ cfg: { url: 'u', key: 'k' }, store, getToken: async () => 't', submit })).toEqual({
      sent: 0,
      pending: 0,
    });
    expect(await readOwnCorrection(GTIN, store)).not.toBeNull();
  });
});
