import { defaultWheatProfile, toggleAllergen } from '../profiles';

describe('toggleAllergen', () => {
  const none = { ...defaultWheatProfile(), allergens: [] };

  it('coeliac alone uses the gluten-free rules', () => {
    const p = toggleAllergen(none, 'gluten');
    expect(p.allergens).toEqual(['gluten']);
    expect(p.wheatStrictness).toBe('CELIAC_GLUTEN_FREE');
  });

  it('wheat allergy wins over coeliac', () => {
    const p = toggleAllergen(toggleAllergen(none, 'gluten'), 'wheat');
    expect(p.wheatStrictness).toBe('STRICT_WHEAT_ALLERGY');
  });

  it('removing wheat leaves coeliac rules', () => {
    const p = toggleAllergen(toggleAllergen(toggleAllergen(none, 'gluten'), 'wheat'), 'wheat');
    expect(p.allergens).toEqual(['gluten']);
    expect(p.wheatStrictness).toBe('CELIAC_GLUTEN_FREE');
  });

  it('other allergens toggle on and off', () => {
    const p = toggleAllergen(none, 'mustard');
    expect(p.allergens).toEqual(['mustard']);
    expect(toggleAllergen(p, 'mustard').allergens).toEqual([]);
  });
});
