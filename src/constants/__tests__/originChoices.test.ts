import { FREQUENT_COUNTRIES, orderedCountries, QUICK_PICKS, searchCountries } from '../originChoices';

describe('Alkuperämaan valinnat', () => {
  it('pikavalinnat ovat käyttäjän toivomassa järjestyksessä', () => {
    expect(QUICK_PICKS.map((q) => q.label)).toEqual([
      'Suomi',
      'Viro',
      'Ruotsi',
      'Pohjoismaat',
      'Eurooppa',
      'Muu maailma',
    ]);
    expect(QUICK_PICKS.every((q) => q.flag.length > 0)).toBe(true);
  });

  it('lista alkaa yleisimmistä maista eikä toista pikavalintoja', () => {
    const list = orderedCountries().map((c) => c.code);
    expect(list.slice(0, FREQUENT_COUNTRIES.length)).toEqual(FREQUENT_COUNTRIES);
    expect(list).not.toContain('FI');
    expect(list).not.toContain('EU');
    expect(new Set(list).size).toBe(list.length);
  });

  it('haku löytää suomeksi ja englanniksi', () => {
    expect(searchCountries('saks').map((c) => c.code)).toEqual(['DE']);
    expect(searchCountries('germ').map((c) => c.code)).toEqual(['DE']);
    expect(searchCountries('thai')[0].code).toBe('TH');
    expect(searchCountries('').length).toBe(orderedCountries().length);
  });
});
