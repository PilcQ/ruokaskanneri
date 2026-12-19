/**
 * Classifies the country of manufacture / origin into the traffic-light zones of the
 * origin card: Finland, Nordics, Europe, rest of the world, unknown.
 *
 * Open Food Facts note: `countries_tags` lists where a product is SOLD, not where it is
 * made. It is therefore never used as the origin – only shown as "Myynnissä: …".
 * Origin is read from manufacturing_places_tags, then origins_tags (or a manual choice).
 */

export type OriginZone = 'FINLAND' | 'NORDIC' | 'EUROPE' | 'WORLD' | 'UNKNOWN';
export type OriginLight = 'GREEN' | 'ORANGE' | 'RED' | 'GREY';

export interface CountryInfo {
  code: string; // ISO 3166-1 alpha-2, or "EU"
  nameFi: string;
  zone: Exclude<OriginZone, 'UNKNOWN'>;
}

export interface OriginInput {
  manufacturingPlacesTags?: string[];
  originsTags?: string[];
  countriesTags?: string[];
  /** Free text, e.g. "Valmistettu Suomessa" or a manual quick pick. */
  manualText?: string;
  /** Manual quick pick from the UI. Wins over everything else. */
  manualZone?: Exclude<OriginZone, 'UNKNOWN'>;
  /** Country picked in the UI (ISO 3166-1 alpha-2). Wins over manualZone when known. */
  manualCountry?: string | null;
}

export interface OriginResult {
  zone: OriginZone;
  light: OriginLight;
  countries: CountryInfo[];
  /** Emoji flag of the primary country (🇫🇮, 🇪🇺 …) or '' */
  flag: string;
  title: string;
  detail?: string;
  /** Where the product is sold according to the database, if known. */
  soldIn: string[];
  source: 'manufacturing' | 'origins' | 'manual' | 'none';
}

const C = (code: string, nameFi: string, zone: CountryInfo['zone'], aliases: string[]) => ({
  info: { code, nameFi, zone },
  aliases,
});

/** Aliases are compared after lower-casing and stripping "en:" style prefixes. */
const COUNTRIES = [
  C('FI', 'Suomi', 'FINLAND', ['finland', 'suomi', 'suomessa', 'suomesta', 'finnish', 'finlande', 'fi']),
  C('AX', 'Ahvenanmaa', 'FINLAND', ['aland', 'åland', 'ahvenanmaa', 'aland-islands']),
  C('SE', 'Ruotsi', 'NORDIC', ['sweden', 'ruotsi', 'ruotsissa', 'sverige', 'se']),
  C('NO', 'Norja', 'NORDIC', ['norway', 'norja', 'norjassa', 'norge', 'no']),
  C('DK', 'Tanska', 'NORDIC', ['denmark', 'tanska', 'tanskassa', 'danmark', 'dk']),
  C('IS', 'Islanti', 'NORDIC', ['iceland', 'islanti', 'islannissa', 'island', 'is']),
  C('FO', 'Färsaaret', 'NORDIC', ['faroe-islands', 'färsaaret']),
  C('GL', 'Grönlanti', 'NORDIC', ['greenland', 'grönlanti']),
  C('EU', 'EU', 'EUROPE', ['european-union', 'eu', 'euroopan-unioni', 'europe', 'eurooppa']),
  C('EE', 'Viro', 'EUROPE', ['estonia', 'viro', 'virossa', 'ee']),
  C('LV', 'Latvia', 'EUROPE', ['latvia', 'latviassa', 'lv']),
  C('LT', 'Liettua', 'EUROPE', ['lithuania', 'liettua', 'liettuassa', 'lt']),
  C('PL', 'Puola', 'EUROPE', ['poland', 'puola', 'puolassa', 'pl']),
  C('DE', 'Saksa', 'EUROPE', ['germany', 'saksa', 'saksassa', 'deutschland', 'de']),
  C('NL', 'Alankomaat', 'EUROPE', ['netherlands', 'alankomaat', 'hollanti', 'hollannissa', 'nl']),
  C('BE', 'Belgia', 'EUROPE', ['belgium', 'belgia', 'belgiassa', 'be']),
  C('LU', 'Luxemburg', 'EUROPE', ['luxembourg', 'luxemburg']),
  C('FR', 'Ranska', 'EUROPE', ['france', 'ranska', 'ranskassa', 'fr']),
  C('ES', 'Espanja', 'EUROPE', ['spain', 'espanja', 'espanjassa', 'es']),
  C('PT', 'Portugali', 'EUROPE', ['portugal', 'portugali', 'pt']),
  C('IT', 'Italia', 'EUROPE', ['italy', 'italia', 'italiassa', 'it']),
  C('AT', 'Itävalta', 'EUROPE', ['austria', 'itävalta', 'itävallassa', 'at']),
  C('CH', 'Sveitsi', 'EUROPE', ['switzerland', 'sveitsi', 'sveitsissä', 'ch']),
  C('IE', 'Irlanti', 'EUROPE', ['ireland', 'irlanti', 'ie']),
  C('GB', 'Iso-Britannia', 'EUROPE', ['united-kingdom', 'iso-britannia', 'englanti', 'uk', 'gb', 'england', 'scotland']),
  C('CZ', 'Tšekki', 'EUROPE', ['czech-republic', 'czechia', 'tšekki', 'tsekki', 'cz']),
  C('SK', 'Slovakia', 'EUROPE', ['slovakia', 'sk']),
  C('HU', 'Unkari', 'EUROPE', ['hungary', 'unkari', 'hu']),
  C('SI', 'Slovenia', 'EUROPE', ['slovenia', 'si']),
  C('HR', 'Kroatia', 'EUROPE', ['croatia', 'kroatia', 'hr']),
  C('RO', 'Romania', 'EUROPE', ['romania', 'ro']),
  C('BG', 'Bulgaria', 'EUROPE', ['bulgaria', 'bg']),
  C('GR', 'Kreikka', 'EUROPE', ['greece', 'kreikka', 'kreikassa', 'gr']),
  C('CY', 'Kypros', 'EUROPE', ['cyprus', 'kypros']),
  C('MT', 'Malta', 'EUROPE', ['malta']),
  C('RS', 'Serbia', 'EUROPE', ['serbia']),
  C('UA', 'Ukraina', 'EUROPE', ['ukraine', 'ukraina']),
  C('US', 'Yhdysvallat', 'WORLD', ['united-states', 'usa', 'yhdysvallat', 'us']),
  C('CA', 'Kanada', 'WORLD', ['canada', 'kanada']),
  C('MX', 'Meksiko', 'WORLD', ['mexico', 'meksiko']),
  C('BR', 'Brasilia', 'WORLD', ['brazil', 'brasilia']),
  C('AR', 'Argentiina', 'WORLD', ['argentina', 'argentiina']),
  C('CL', 'Chile', 'WORLD', ['chile']),
  C('PE', 'Peru', 'WORLD', ['peru']),
  C('EC', 'Ecuador', 'WORLD', ['ecuador']),
  C('CO', 'Kolumbia', 'WORLD', ['colombia', 'kolumbia']),
  C('CR', 'Costa Rica', 'WORLD', ['costa-rica']),
  C('CN', 'Kiina', 'WORLD', ['china', 'kiina', 'kiinassa']),
  C('JP', 'Japani', 'WORLD', ['japan', 'japani']),
  C('KR', 'Etelä-Korea', 'WORLD', ['south-korea', 'etelä-korea']),
  C('TH', 'Thaimaa', 'WORLD', ['thailand', 'thaimaa', 'thaimaassa']),
  C('VN', 'Vietnam', 'WORLD', ['vietnam', 'viet-nam']),
  C('IN', 'Intia', 'WORLD', ['india', 'intia']),
  C('ID', 'Indonesia', 'WORLD', ['indonesia']),
  C('MY', 'Malesia', 'WORLD', ['malaysia', 'malesia']),
  C('PH', 'Filippiinit', 'WORLD', ['philippines', 'filippiinit']),
  C('LK', 'Sri Lanka', 'WORLD', ['sri-lanka']),
  C('TR', 'Turkki', 'WORLD', ['turkey', 'turkiye', 'turkki']),
  C('IL', 'Israel', 'WORLD', ['israel']),
  C('EG', 'Egypti', 'WORLD', ['egypt', 'egypti']),
  C('MA', 'Marokko', 'WORLD', ['morocco', 'marokko']),
  C('ZA', 'Etelä-Afrikka', 'WORLD', ['south-africa', 'etelä-afrikka']),
  C('KE', 'Kenia', 'WORLD', ['kenya', 'kenia']),
  C('CI', 'Norsunluurannikko', 'WORLD', ['cote-d-ivoire', 'ivory-coast', 'norsunluurannikko']),
  C('GH', 'Ghana', 'WORLD', ['ghana']),
  C('AU', 'Australia', 'WORLD', ['australia']),
  C('NZ', 'Uusi-Seelanti', 'WORLD', ['new-zealand', 'uusi-seelanti']),
  C('RU', 'Venäjä', 'WORLD', ['russia', 'venäjä']),
];

/** All known countries (and EU), for the country picker. */
export const KNOWN_COUNTRIES: readonly CountryInfo[] = COUNTRIES.map((c) => c.info);

export function countryByCode(code: string | null | undefined): CountryInfo | null {
  if (!code) return null;
  const up = code.toUpperCase();
  return KNOWN_COUNTRIES.find((c) => c.code === up) ?? null;
}

/** Lower-case search keys of a country (Finnish name + aliases). */
export function countrySearchKeys(code: string): string[] {
  const c = COUNTRIES.find((x) => x.info.code === code);
  return c ? [c.info.nameFi.toLowerCase(), ...c.aliases] : [];
}

const ALIAS_INDEX = new Map<string, CountryInfo>();
for (const c of COUNTRIES) for (const a of c.aliases) ALIAS_INDEX.set(a, c.info);

const ZONE_RANK: Record<CountryInfo['zone'], number> = { FINLAND: 0, NORDIC: 1, EUROPE: 2, WORLD: 3 };

export function flagEmoji(code: string): string {
  if (code === 'EU') return '🇪🇺';
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** "en:finland" -> "finland", "Valmistettu Suomessa" -> tokens. */
function cleanTag(tag: string): string {
  return tag.trim().toLowerCase().replace(/^[a-z]{2}:/, '');
}

export function lookupCountry(raw: string): CountryInfo | null {
  const tag = cleanTag(raw);
  const direct = ALIAS_INDEX.get(tag) ?? ALIAS_INDEX.get(tag.replace(/\s+/g, '-'));
  if (direct) return direct;
  // Free text: look for any multi-letter alias as a whole word.
  const words = tag.split(/[^a-zåäöš-]+/).filter((w) => w.length > 2);
  for (const w of words) {
    const hit = ALIAS_INDEX.get(w);
    if (hit) return hit;
  }
  return null;
}

function resolveList(tags: string[] | undefined): CountryInfo[] {
  const out: CountryInfo[] = [];
  for (const t of tags ?? []) {
    const c = lookupCountry(t);
    if (c && !out.some((o) => o.code === c.code)) out.push(c);
  }
  return out;
}

const ZONE_LIGHT: Record<OriginZone, OriginLight> = {
  FINLAND: 'GREEN',
  NORDIC: 'GREEN',
  EUROPE: 'ORANGE',
  WORLD: 'RED',
  UNKNOWN: 'GREY',
};

const MANUAL_ZONE_INFO: Record<Exclude<OriginZone, 'UNKNOWN'>, CountryInfo> = {
  FINLAND: { code: 'FI', nameFi: 'Suomi', zone: 'FINLAND' },
  NORDIC: { code: '', nameFi: 'Pohjoismaat', zone: 'NORDIC' },
  EUROPE: { code: 'EU', nameFi: 'EU / Eurooppa', zone: 'EUROPE' },
  WORLD: { code: '', nameFi: 'Muu maailma', zone: 'WORLD' },
};

export function classifyOrigin(input: OriginInput): OriginResult {
  const soldIn = resolveList(input.countriesTags).map((c) => c.nameFi);

  let countries: CountryInfo[] = [];
  let source: OriginResult['source'] = 'none';

  const pickedCountry = countryByCode(input.manualCountry);
  if (pickedCountry) {
    countries = [pickedCountry];
    source = 'manual';
  } else if (input.manualZone) {
    countries = [MANUAL_ZONE_INFO[input.manualZone]];
    source = 'manual';
  } else if (input.manualText && lookupCountry(input.manualText)) {
    countries = [lookupCountry(input.manualText)!];
    source = 'manual';
  } else {
    countries = resolveList(input.manufacturingPlacesTags);
    source = countries.length ? 'manufacturing' : 'none';
    if (!countries.length) {
      countries = resolveList(input.originsTags);
      source = countries.length ? 'origins' : 'none';
    }
  }

  if (!countries.length) {
    return {
      zone: 'UNKNOWN',
      light: 'GREY',
      countries: [],
      flag: '',
      title: 'Alkuperämaata ei löytynyt – voit lisätä sen',
      detail: soldIn.length ? `Myynnissä: ${soldIn.join(', ')} (ei kerro valmistusmaata)` : undefined,
      soldIn,
      source: 'none',
    };
  }

  // Several countries: show the most distant zone (conservative) and list all.
  const sorted = [...countries].sort((a, b) => ZONE_RANK[b.zone] - ZONE_RANK[a.zone]);
  const primary = sorted[0];
  const zone = primary.zone;
  const label = source === 'origins' ? 'Alkuperä' : 'Valmistusmaa';
  const names = countries.map((c) => c.nameFi).join(', ');

  return {
    zone,
    light: ZONE_LIGHT[zone],
    countries,
    flag: flagEmoji(primary.code),
    title: `${label}: ${names}`,
    detail: countries.length > 1 ? 'Useita maita – näytetään kaukaisin.' : undefined,
    soldIn,
    source,
  };
}

/** GS1 prefixes 640–649 belong to GS1 Finland. This says where the brand owner registered the code, not where the food is made. */
export function isFinnishGs1Prefix(gtin: string): boolean {
  const code = gtin.length === 14 ? gtin.slice(1) : gtin;
  return code.length === 13 && /^64\d/.test(code);
}
