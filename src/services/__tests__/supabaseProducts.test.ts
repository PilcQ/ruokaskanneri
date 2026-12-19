import { fetchSupabaseProduct, readSupabaseConfig, submitCorrection, type ProductRow } from '../supabaseProducts';
import { lookupProduct } from '../productRepository';
import { fetchOpenFoodFacts } from '../openFoodFacts';

const cfg = { url: 'https://x.supabase.co', key: 'sb_publishable_test' };

const row: ProductRow = {
  gtin: '6412345678907',
  name: 'Ruisleipä',
  brand: null,
  ingredients_text: 'ruisjauho, vesi, suola',
  ingredients_lang: 'fi',
  origin_zone: 'FINLAND',
  manufacturing_places_tags: [],
  origins_tags: [],
  traces_tags: [],
  allergens_tags: [],
  source: 'community',
  verification_status: 'community_ocr_unverified',
  ocr_uncertain: true,
  ingredients_updated_at: '2026-12-19T10:00:00Z',
};

function recordingFetch(status: number, body: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  }) as unknown as typeof fetch;
  return { impl, calls };
}

describe('Supabase products', () => {
  it('readSupabaseConfig vaatii molemmat arvot ja siistii URL:n', () => {
    expect(readSupabaseConfig({})).toBeNull();
    expect(
      readSupabaseConfig({ EXPO_PUBLIC_SUPABASE_URL: 'https://x.supabase.co/', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'k' }),
    ).toEqual({ url: 'https://x.supabase.co', key: 'k' });
  });

  it('hakee tuotteen ja lähettää avaimen vain apikey-otsakkeessa', async () => {
    const f = recordingFetch(200, [row]);
    const r = await fetchSupabaseProduct(row.gtin, cfg, { fetchImpl: f.impl });
    expect(r.status).toBe('found');
    if (r.status === 'found') {
      expect(r.product.verificationStatus).toBe('community_ocr_unverified');
      expect(r.product.ocrUncertain).toBe(true);
      expect(r.product.originZone).toBe('FINLAND');
    }
    expect(f.calls[0].url).toBe('https://x.supabase.co/rest/v1/products?gtin=eq.6412345678907&select=*&limit=1');
    const h = f.calls[0].init?.headers as Record<string, string>;
    expect(h.apikey).toBe('sb_publishable_test');
    expect(h.Authorization).toBeUndefined();
  });

  it('tyhjä vastaus -> not_found', async () => {
    const f = recordingFetch(200, []);
    expect((await fetchSupabaseProduct('1', cfg, { fetchImpl: f.impl })).status).toBe('not_found');
  });

  it('submitCorrection lähettää tarkistusjonoon käyttäjän tokenilla', async () => {
    const f = recordingFetch(200, 42);
    const r = await submitCorrection(
      {
        gtin: row.gtin,
        name: 'Ruisleipä',
        ingredientsText: null,
        originZone: 'EUROPE',
        originCountry: 'DE',
        userConfirmed: true,
        ocrUncertain: false,
      },
      cfg,
      'user-token',
      f.impl,
    );
    expect(r).toEqual({ ok: true, id: 42 });
    expect(f.calls[0].url).toBe('https://x.supabase.co/rest/v1/rpc/submit_correction');
    const h = f.calls[0].init!.headers as Record<string, string>;
    expect(h.Authorization).toBe('Bearer user-token');
    expect(h.apikey).toBe('sb_publishable_test');
    expect(JSON.parse(f.calls[0].init!.body as string)).toEqual({
      p_gtin: row.gtin,
      p_name: 'Ruisleipä',
      p_ingredients_text: null,
      p_origin_zone: 'EUROPE',
      p_origin_country: 'DE',
      p_user_confirmed: true,
      p_ocr_uncertain: false,
    });
  });

  it('hylätty data (400) ei jää uudelleenyritykseen, palvelinvirhe jää', async () => {
    const base = { gtin: row.gtin, name: null, ingredientsText: 'x', originZone: null, originCountry: null, userConfirmed: true, ocrUncertain: false };
    expect(await submitCorrection(base, cfg, 't', recordingFetch(400, {}).impl)).toMatchObject({ ok: false, retry: false });
    expect(await submitCorrection(base, cfg, 't', recordingFetch(503, {}).impl)).toMatchObject({ ok: false, retry: true });
  });
});

describe('Hakuketju Supabase -> Open Food Facts -> ei löytynyt', () => {
  const offFound = recordingFetch(200, { status: 1, product: { product_name_fi: 'OFF', ingredients_text_fi: 'riisi' } });
  const offMissing = recordingFetch(200, { status: 0 });

  it('Supabase-osuma voittaa', async () => {
    const sb = recordingFetch(200, [row]);
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offFound.impl }),
    ]);
    expect(r.status === 'found' && r.product.source).toBe('supabase');
  });

  it('Supabase tyhjä -> Open Food Facts', async () => {
    const sb = recordingFetch(200, []);
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offFound.impl }),
    ]);
    expect(r.status === 'found' && r.product.source).toBe('openfoodfacts');
  });

  it('Supabase-virhe ei estä Open Food Facts -hakua', async () => {
    const sb = recordingFetch(500, {});
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offFound.impl }),
    ]);
    expect(r.status).toBe('found');
  });

  it('OFF-virhe ei väitä tuotetta tuntemattomaksi -> error', async () => {
    const sb = recordingFetch(200, []);
    const offDown = recordingFetch(503, {});
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offDown.impl }),
    ]);
    expect(r.status).toBe('error');
  });

  it('Supabase-virhe + OFF ei löydä -> error (uudelleenyritys näkyy)', async () => {
    const sb = recordingFetch(404, {});
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offMissing.impl }),
    ]);
    expect(r.status).toBe('error');
  });

  it('kumpikaan ei löydä -> not_found', async () => {
    const sb = recordingFetch(200, []);
    const r = await lookupProduct(row.gtin, [
      (g) => fetchSupabaseProduct(g, cfg, { fetchImpl: sb.impl }),
      (g) => fetchOpenFoodFacts(g, { fetchImpl: offMissing.impl }),
    ]);
    expect(r.status).toBe('not_found');
  });
});
