import type { UserProfile } from './types';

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
