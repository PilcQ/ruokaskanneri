import { cleanIngredientsText, fetchOpenFoodFacts, mapOffProduct } from '../openFoodFacts';
import { lookupProduct } from '../productRepository';

const fakeFetch = (status: number, body: unknown) =>
  (async () => ({ status, ok: status >= 200 && status < 300, json: async () => body })) as unknown as typeof fetch;

describe('Open Food Facts', () => {
  it('suosii suomenkielisiä kenttiä ja siivoaa _korostukset_', () => {
    const p = mapOffProduct('6412345678907', {
      product_name: 'Bread',
      product_name_fi: 'Leipä',
      ingredients_text: 'wheat flour',
      ingredients_text_fi: '_VEHNÄJAUHO_, vesi',
      origins_tags: ['en:finland'],
      last_modified_t: 1700000000,
    });
    expect(p.name).toBe('Leipä');
    expect(p.ingredientsText).toBe('VEHNÄJAUHO, vesi');
    expect(p.ingredientsLang).toBe('fi');
    expect(p.ingredientsUpdatedAt).toBe('2023-11-14T22:13:20.000Z');
  });

  it('tuotekuva: tarkempi etukuva ensin, pieni varalla', () => {
    expect(mapOffProduct('1', { image_front_url: 'https://img/400.jpg', image_front_small_url: 'https://img/200.jpg' }).imageUrl).toBe(
      'https://img/400.jpg',
    );
    expect(mapOffProduct('1', { image_front_small_url: 'https://img/200.jpg' }).imageUrl).toBe('https://img/200.jpg');
    expect(mapOffProduct('1', {}).imageUrl).toBeNull();
  });

  it('käyttää yleistä ainesosatekstiä, jos suomenkielinen puuttuu', () => {
    const p = mapOffProduct('1', { ingredients_text: 'rice, salt', lang: 'en' });
    expect(p.ingredientsText).toBe('rice, salt');
    expect(p.ingredientsLang).toBe('en');
  });

  it('status 0 -> not_found', async () => {
    const r = await fetchOpenFoodFacts('1', { fetchImpl: fakeFetch(200, { status: 0 }) });
    expect(r.status).toBe('not_found');
  });

  it('404 -> not_found', async () => {
    expect((await fetchOpenFoodFacts('1', { fetchImpl: fakeFetch(404, {}) })).status).toBe('not_found');
  });

  it('cleanIngredientsText', () => {
    expect(cleanIngredientsText('  _vehnä_  jauho ')).toBe('vehnä jauho');
  });
});

describe('lookupProduct', () => {
  it('jatkaa seuraavaan lähteeseen, jos ainesosat puuttuvat', async () => {
    const base = mapOffProduct('1', { product_name: 'X' });
    const withText = mapOffProduct('1', { product_name: 'X', ingredients_text_fi: 'riisi' });
    const r = await lookupProduct('1', [
      async () => ({ status: 'found', product: base }),
      async () => ({ status: 'found', product: withText }),
    ]);
    expect(r.status === 'found' && r.product.ingredientsText).toBe('riisi');
  });

  it('palauttaa löydetyn tuotteen ilman tekstiä, jos mikään lähde ei tunne tekstiä', async () => {
    const base = mapOffProduct('1', { product_name: 'X' });
    const r = await lookupProduct('1', [async () => ({ status: 'found', product: base }), async () => ({ status: 'not_found', gtin: '1' })]);
    expect(r.status).toBe('found');
  });
});
