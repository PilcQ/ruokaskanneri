import type { AllergenId, UserProfile } from './types';

/** Default profile: severe wheat allergy, strict mode, traces red. */
export function defaultWheatProfile(id = 'oma'): UserProfile {
  return {
    id,
    name: 'Oma profiili',
    allergens: ['wheat'],
    wheatStrictness: 'STRICT_WHEAT_ALLERGY',
    traceSetting: 'RED',
    extras: [],
    customAvoid: [],
  };
}

export function defaultCeliacProfile(id = 'keliakia'): UserProfile {
  return {
    id,
    name: 'Keliakia',
    allergens: ['gluten'],
    wheatStrictness: 'CELIAC_GLUTEN_FREE',
    traceSetting: 'ORANGE',
    extras: [],
    customAvoid: [],
  };
}

/**
 * Turns one allergen on or off. Wheat allergy and coeliac share the engine's strictness setting:
 * wheat allergy is the stricter one and wins; coeliac alone switches to the gluten-free rules.
 */
export function toggleAllergen(p: UserProfile, id: AllergenId): UserProfile {
  const on = !p.allergens.includes(id);
  const allergens = on ? [...p.allergens, id] : p.allergens.filter((a) => a !== id);
  const wheatStrictness =
    !allergens.includes('wheat') && allergens.includes('gluten') ? 'CELIAC_GLUTEN_FREE' : 'STRICT_WHEAT_ALLERGY';
  return { ...p, allergens, wheatStrictness };
}
