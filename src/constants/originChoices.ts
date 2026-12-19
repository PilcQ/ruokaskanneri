/**
 * Origin picker contents. Quick picks come first (the user's order), then single countries
 * ordered by how often they appear as a food origin in Finnish shops, then the rest A–Ö.
 * The frequency order is static for now; it can later come from approved data.
 */

import {
  countryByCode,
  countrySearchKeys,
  flagEmoji,
  KNOWN_COUNTRIES,
  type CountryInfo,
  type OriginZone,
} from '@/engine/originClassifier';

export type Zone = Exclude<OriginZone, 'UNKNOWN'>;

export interface OriginChoice {
  zone: Zone;
  /** ISO 3166-1 alpha-2, or null for a whole region. */
  country: string | null;
}

export interface QuickPick extends OriginChoice {
  key: string;
  label: string;
  flag: string;
}

export const QUICK_PICKS: QuickPick[] = [
  { key: 'FI', label: 'Suomi', flag: flagEmoji('FI'), zone: 'FINLAND', country: 'FI' },
  { key: 'EE', label: 'Viro', flag: flagEmoji('EE'), zone: 'EUROPE', country: 'EE' },
  { key: 'SE', label: 'Ruotsi', flag: flagEmoji('SE'), zone: 'NORDIC', country: 'SE' },
  { key: 'NORDIC', label: 'Pohjoismaat', flag: flagEmoji('NO') + flagEmoji('DK'), zone: 'NORDIC', country: null },
  { key: 'EUROPE', label: 'Eurooppa', flag: flagEmoji('EU'), zone: 'EUROPE', country: null },
  { key: 'WORLD', label: 'Muu maailma', flag: '🌍', zone: 'WORLD', country: null },
];

/** Most common origins after the quick picks. */
export const FREQUENT_COUNTRIES = [
  'DE', 'PL', 'IT', 'NL', 'DK', 'NO', 'ES', 'FR', 'BE', 'LT', 'LV', 'AT', 'GB', 'US', 'CN', 'TH',
  'IN', 'VN', 'TR', 'EG', 'ID', 'BR',
];

const QUICK_CODES = new Set(['FI', 'EE', 'SE', 'EU']);

/** Countries for the list below the quick picks: frequent first, then the rest alphabetically. */
export function orderedCountries(): CountryInfo[] {
  const frequent = FREQUENT_COUNTRIES.map((c) => countryByCode(c)).filter((c): c is CountryInfo => !!c);
  const rest = KNOWN_COUNTRIES.filter((c) => !QUICK_CODES.has(c.code) && !FREQUENT_COUNTRIES.includes(c.code)).sort(
    (a, b) => a.nameFi.localeCompare(b.nameFi, 'fi'),
  );
  return [...frequent, ...rest];
}

export function searchCountries(query: string): CountryInfo[] {
  const q = query.trim().toLowerCase();
  const all = orderedCountries();
  if (!q) return all;
  return all.filter((c) => countrySearchKeys(c.code).some((k) => k.startsWith(q) || k.includes(` ${q}`)));
}

export function choiceForCountry(c: CountryInfo): OriginChoice {
  return { zone: c.zone, country: c.code };
}

export function sameChoice(a: OriginChoice | null, b: OriginChoice | null): boolean {
  return !!a && !!b && a.zone === b.zone && a.country === b.country;
}
