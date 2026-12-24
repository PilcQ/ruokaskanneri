/**
 * Term tables for the rule engine. Patterns run on normalized (lower-case) text.
 * Patterns match anywhere inside a word unless `wordStart` is set, so compounds like
 * "täysjyvävehnäjauho" are caught. Keep false positives in mind (tattari, maissitärkkelys).
 */

import type { AllergenId, ExtraId } from './types';

export interface TermRule {
  /** Regex source, matched with the 'g' flag. */
  pattern: string;
  /** The match must start a word. */
  wordStart?: boolean;
  /** The match must also end the word (inflection endings can be added to the pattern). */
  wordEnd?: boolean;
  /** Skip when the compound part before the match ends with one of these. */
  excludePrefixes?: string[];
  /** Skip when the whole word matches this regex source. */
  excludeWord?: string;
}

// "vehnätön", "vehnättömästä", "gluteeniton", "gluteenittomia" must not count.
const NOT_FREE = '(?!t[oö]n|tt[oö]m)';

/** Category A – certain wheat. */
export const WHEAT_TERMS: TermRule[] = [
  { pattern: `vehn[äa]${NOT_FREE}` },
  { pattern: 'spel(tt?i|t)' },
  { pattern: 'khorasan' },
  { pattern: 'kamut' },
  { pattern: 'durum' },
  { pattern: 'manna(ryyn|suurimo)' },
  { pattern: 'couscous|kuskus' },
  { pattern: 'bulgur' },
  { pattern: 'seitan' },
  { pattern: 'korppujauh' },
  { pattern: `gluteeni${NOT_FREE}` },
  { pattern: 'ruisvehn|triticale' },
  // English / Swedish labels that often appear in Open Food Facts data.
  { pattern: 'wheat', excludePrefixes: ['buck'] },
  { pattern: 'semolina' },
  { pattern: '(?<![a-z])gluten(?![ -]?free|fri)' },
  { pattern: 'vete', wordStart: true },
  { pattern: 'dinkel' },
];

/** Other gluten grains (active for celiac mode or when "gluten" is chosen). */
export const GLUTEN_GRAIN_TERMS: TermRule[] = [
  { pattern: 'ruis|rukii|rukis' },
  { pattern: 'ohra' },
  { pattern: 'kaura' },
  { pattern: 'mallas|maltaa|maltai' },
  { pattern: 'barley' },
  { pattern: 'rye', wordStart: true },
  { pattern: 'oat', wordStart: true },
  { pattern: 'malt', wordStart: true, excludeWord: '^malt[oi]' },
];

export type UnclearGroup =
  | 'starch'
  | 'hydrolysate'
  | 'polyol'
  | 'vinegar'
  | 'protein'
  | 'grain'
  | 'flour'
  | 'malt';

export interface UnclearTerm extends TermRule {
  group: UnclearGroup;
}

/**
 * Category B – hidden wheat risk. Ordered longest-first: an accepted match blocks
 * shorter overlapping ones ("glukoosi-fruktoosisiirappi" before "fruktoosi").
 */
export const UNCLEAR_TERMS: UnclearTerm[] = [
  { group: 'hydrolysate', pattern: 'glukoosi-?fruktoosi-?siirap' },
  { group: 'hydrolysate', pattern: 'fruktoosi-?glukoosi-?siirap' },
  { group: 'hydrolysate', pattern: 'glukoosi-?siirap' },
  { group: 'hydrolysate', pattern: 'tärkkelys-?siirap' },
  { group: 'polyol', pattern: 'sorbitoli-?siirap' },
  { group: 'polyol', pattern: 'maltitoli-?siirap' },
  { group: 'hydrolysate', pattern: 'maltodekstriin' },
  { group: 'hydrolysate', pattern: 'dekstroos' },
  { group: 'hydrolysate', pattern: 'rypälesokeri' },
  { group: 'hydrolysate', pattern: 'dekstriin' },
  { group: 'hydrolysate', pattern: 'hedelmäsokeri' },
  { group: 'hydrolysate', pattern: 'fruktoos' },
  { group: 'polyol', pattern: 'sorbitol' },
  { group: 'polyol', pattern: 'mannitol' },
  { group: 'polyol', pattern: 'maltitol' },
  { group: 'polyol', pattern: 'isomalt' },
  { group: 'polyol', pattern: 'ksylitol' },
  { group: 'protein', pattern: 'kasviproteiinihydrolysaat' },
  { group: 'protein', pattern: 'hydrolysoitu kasviproteiin' },
  { group: 'starch', pattern: 'tärkkel(ys|yks)' },
  { group: 'vinegar', pattern: 'etik(ka|a|oi)' },
  { group: 'grain', pattern: `vilja${NOT_FREE}` },
  { group: 'malt', pattern: 'mallas|maltaa|maltai' },
  { group: 'flour', pattern: 'jauho', excludePrefixes: ['korppu'] },
  // Additive codes: modified starches E1404–E1451 and starch-based polyols.
  { group: 'starch', pattern: '(?<![a-z0-9])e[ -]?14(0[4-9]|[1-4][0-9]|5[01])(?![0-9])' },
  { group: 'polyol', pattern: '(?<![a-z0-9])e[ -]?(420|421|953|965|967)(?![0-9])' },
  // English
  { group: 'hydrolysate', pattern: 'glucose[ -]fructose syrup|glucose syrup' },
  { group: 'hydrolysate', pattern: 'maltodextrin' },
  { group: 'hydrolysate', pattern: 'dextrose' },
  { group: 'starch', pattern: 'starch' },
  { group: 'vinegar', pattern: 'vinegar' },
  { group: 'protein', pattern: 'hydroly[sz]ed (vegetable|plant) protein' },
];

/** Plain-language reasons shown in the result view. */
export const UNCLEAR_EXPLANATIONS: Record<UnclearGroup, string> = {
  starch: 'Tärkkelys voi olla vehnästä. Alkuperäkasvia ei mainittu.',
  hydrolysate:
    'Voidaan valmistaa vehnätärkkelyksestä, eikä vehnää tarvitse silloin merkitä. Alkuperää ei mainittu.',
  polyol: 'Voidaan valmistaa vehnätärkkelyksestä. Alkuperää ei mainittu.',
  vinegar: 'Väkiviina- tai tavallinen etikka voi olla valmistettu viljasta. Raaka-ainetta ei mainittu.',
  protein: 'Hydrolysoitu kasviproteiini voi olla vehnästä. Kasvia ei mainittu.',
  grain: 'Viljaa ei ole nimetty – voi olla vehnää.',
  flour: 'Jauhon viljaa ei ole nimetty – voi olla vehnää.',
  malt: 'Mallas voi olla vehnästä tai ohrasta.',
};

/** Groups that EU law treats as gluten-free starch hydrolysates (celiac mode -> GREEN + info). */
export const CELIAC_SAFE_GROUPS: UnclearGroup[] = ['hydrolysate', 'polyol', 'starch', 'vinegar', 'protein'];

/**
 * Origins that resolve a Category B term to SAFE. Matched as word stems so inflections
 * ("maissista", "perunasta", "sokerijuurikkaasta") work.
 */
export const SAFE_ORIGIN_STEMS = [
  'maissi',
  'maissin',
  'peruna',
  'riisi',
  'tapioka',
  'maniok',
  'herne',
  'koivu',
  'omena',
  'viini',
  'punaviini',
  'valkoviini',
  'balsami',
  'sokerijuurik',
  'sokeriruo',
  // English
  'corn',
  'maize',
  'potato',
  'rice',
  'tapioca',
  'cassava',
  'pea',
  'birch',
  'apple',
  'wine',
  'beet',
  'cane',
];

/** Extra non-wheat plants accepted only for unnamed flour ("jauho"). */
export const NON_WHEAT_FLOUR_STEMS = [
  'tattari',
  'kvinoa',
  'hirssi',
  'durra',
  'amarant',
  'kikherne',
  'linssi',
  'härkäpapu',
  'papu',
  'soija',
  'manteli',
  'kookos',
  'kastanja',
  'chia',
  'pellava',
  'auringonkukka',
  'hamppu',
  'ruis',
  'ohra',
  'kaura',
  'teff',
  'banaani',
];

/** Prefix parts that may glue safe stems together ("punaviini", "omenaviini"). */
export const SAFE_PREFIX_PARTS = [
  'maissi',
  'peruna',
  'riisi',
  'tapioka',
  'maniokki',
  'herne',
  'koivu',
  'omena',
  'viini',
  'puna',
  'valko',
  'balsami',
  'sokerijuurikas',
  'sokerijuurikkaan',
  'sokeriruoko',
  'sokeriruo',
  'luomu',
];

export const OTHER_ALLERGEN_TERMS: Record<
  Exclude<AllergenId, 'wheat' | 'gluten'>,
  TermRule[]
> = {
  milk: [
    {
      pattern: 'maito(?!happo)',
      excludePrefixes: ['kookos', 'manteli', 'soija', 'riisi', 'kaura', 'cashew', 'herne'],
    },
    { pattern: 'kerma', excludePrefixes: ['kookos', 'kaura', 'soija'] },
    { pattern: 'voi(ta|ssa|sta|n)?(?! sisält)', wordEnd: true, excludePrefixes: ['kaakao', 'shea', 'pähkinä', 'manteli', 'kookos'] },
    { pattern: 'hera(?!kl)' },
    { pattern: 'kasein' },
    { pattern: 'laktoos(?!it[oö]n|itt[oö]m)' },
    { pattern: 'laktalbumiin|laktoglobuliin' },
    { pattern: 'juusto' },
    { pattern: 'jogurt' },
    { pattern: 'rahka' },
    { pattern: 'piimä' },
    { pattern: 'smetana' },
    { pattern: 'milk', excludePrefixes: ['coconut', 'almond', 'soy', 'oat', 'rice'] },
    { pattern: 'butter', excludePrefixes: ['cocoa', 'shea', 'peanut', 'nut'] },
    { pattern: 'cream', excludePrefixes: ['coconut'] },
    { pattern: 'whey' },
    { pattern: 'casein' },
    { pattern: 'cheese' },
  ],
  egg: [
    { pattern: 'kananmun' },
    { pattern: 'muna', wordStart: true, excludeWord: '^munakoiso' },
    { pattern: 'munan', wordStart: true },
    { pattern: 'ovalbumiin|lysotsyym' },
    { pattern: 'egg', wordStart: true, excludeWord: '^eggplant' },
  ],
  nuts: [
    { pattern: 'pähkinä', excludePrefixes: ['maa', 'kookos', 'muskotti'] },
    { pattern: 'manteli' },
    { pattern: 'cashew' },
    { pattern: 'pekaani' },
    { pattern: 'pistaasi' },
    { pattern: 'makadamia' },
    { pattern: 'almond' },
    { pattern: 'hazelnut|walnut|pecan|pistachio|macadamia' },
    { pattern: 'nuts?', wordEnd: true, excludePrefixes: ['pea', 'coco', 'nutmeg'] },
  ],
  peanut: [{ pattern: 'maapähkin' }, { pattern: 'peanut|arachis' }],
  soy: [{ pattern: 'soija' }, { pattern: 'soy', wordStart: true }, { pattern: 'soja' }],
  fish: [
    { pattern: 'kala', excludeWord: '^kalamari' },
    { pattern: 'lohi', wordStart: true },
    { pattern: 'lohe', wordStart: true },
    { pattern: 'silakk|silli|turska|anjovis|sardiini|makrill|tonnikal' },
    { pattern: 'fish' },
  ],
  crustacean: [
    { pattern: 'äyriäi' },
    { pattern: 'katkarap|hummeri|krilli' },
    { pattern: 'rapu' },
    { pattern: 'shrimp|prawn|crab|lobster' },
  ],
  mollusc: [
    { pattern: 'nilviäi' },
    { pattern: 'simpuk|mustekal|kalmari|seepia' },
    // Osterivinokas is a mushroom, not an oyster.
    { pattern: 'osteri', excludeWord: '^osterivinok' },
    { pattern: 'etana', wordStart: true },
    { pattern: 'mollus|squid|octopus|mussel|oyster|clam|scallop|escargot|blötdjur|bläckfisk' },
  ],
  sesame: [{ pattern: 'seesam' }, { pattern: 'sesam' }],
  celery: [{ pattern: 'selleri' }, { pattern: 'celer' }],
  mustard: [{ pattern: 'sinap' }, { pattern: 'mustard' }, { pattern: 'senap' }],
  lupin: [{ pattern: 'lupiin' }, { pattern: 'lupin', wordStart: true }],
  sulphites: [
    { pattern: 'sulfiit|sulfit|sulphit' },
    { pattern: 'rikkidioksid|sulfur dioxide|sulphur dioxide|svaveldioxid' },
    { pattern: '(?<![a-z0-9])e[ -]?22[0-8](?![0-9])' },
  ],
};

export const EXTRA_TERMS: Record<ExtraId, TermRule[]> = {
  lactose: [{ pattern: 'laktoos(?!it[oö]n|itt[oö]m)' }, { pattern: 'lactose(?![ -]?free)' }],
  palm_oil: [{ pattern: 'palmu(öljy|rasva|ydin|stear)' }, { pattern: 'palm (oil|fat|kernel)' }],
  sweeteners: [
    { pattern: 'makeutusain' },
    { pattern: 'aspartaam|sukraloos|asesulfaam|sakariin|syklamaat|steviol|neotaam|advantaam' },
    { pattern: '(?<![a-z0-9])e[ -]?(950|951|952|954|955|960|961|962|969)[a-z]?(?![0-9])' },
    { pattern: 'aspartame|sucralose|acesulfame|saccharin|cyclamate|sweetener' },
  ],
  // Gelatine (liivate) is made from animal skin and bones. "Kasviliivate" is plant-based gelling agent.
  gelatin: [
    { pattern: 'liivat', excludeWord: '^kasvi' },
    { pattern: 'gelatiin' },
    { pattern: 'gelatin', excludeWord: '^kasvi' },
    // Old E number for gelatine, still seen on some labels.
    { pattern: '(?<![a-z0-9])e[ -]?441(?![0-9])' },
  ],
};

/** Phrases that open a "may contain" statement; the statement runs to the end of the sentence. */
export const TRACE_PHRASES =
  '(saattaa|voi) sisältää|valmistettu[^.;]{0,40}?(tehtaassa|linjalla|tiloissa|laitoksessa)|samalla (tuotanto)?linjalla|samoissa tiloissa|pieni[äa] määri[äa]|jäämiä|may contain|traces? of|kan innehålla|spår av';

/** Open Food Facts allergen / trace tags -> allergen ids. */
export const OFF_TAG_TO_ALLERGEN: Record<string, AllergenId[]> = {
  'en:gluten': ['gluten', 'wheat'],
  'en:wheat': ['wheat', 'gluten'],
  'en:milk': ['milk'],
  'en:eggs': ['egg'],
  'en:nuts': ['nuts'],
  'en:peanuts': ['peanut'],
  'en:soybeans': ['soy'],
  'en:fish': ['fish'],
  'en:crustaceans': ['crustacean'],
  'en:sesame-seeds': ['sesame'],
  'en:molluscs': ['mollusc'],
  'en:celery': ['celery'],
  'en:mustard': ['mustard'],
  'en:lupin': ['lupin'],
  'en:sulphur-dioxide-and-sulphites': ['sulphites'],
};

export const ALLERGEN_LABELS_FI: Record<AllergenId, string> = {
  wheat: 'vehnä',
  gluten: 'gluteeni',
  milk: 'maitoproteiini',
  egg: 'kananmuna',
  nuts: 'pähkinät',
  peanut: 'maapähkinä',
  soy: 'soija',
  fish: 'kala',
  crustacean: 'äyriäiset',
  mollusc: 'nilviäiset',
  sesame: 'seesami',
  celery: 'selleri',
  mustard: 'sinappi',
  lupin: 'lupiini',
  sulphites: 'sulfiitit',
};

export const EXTRA_LABELS_FI: Record<ExtraId, string> = {
  lactose: 'laktoosi',
  palm_oil: 'palmuöljy',
  sweeteners: 'makeutusaineet',
  gelatin: 'liivate (gelatiini)',
};
