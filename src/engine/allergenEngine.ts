/**
 * Deterministic allergen rule engine.
 *
 * All safety decisions are made here with explicit, unit-tested rules. No language model
 * ever decides whether an ingredient is safe. Input: ingredient text (+ OCR uncertainty
 * info) and a user profile. Output: traffic light, findings and highlight ranges.
 */

import {
  followingParen,
  isWordChar,
  normalizeIngredients,
  previousWord,
  toOriginalRange,
  wordAround,
  type Normalized,
  type WordRange,
} from './normalize';
import {
  ALLERGEN_LABELS_FI,
  CELIAC_SAFE_GROUPS,
  EXTRA_LABELS_FI,
  EXTRA_TERMS,
  GLUTEN_GRAIN_TERMS,
  NON_WHEAT_FLOUR_STEMS,
  OFF_TAG_TO_ALLERGEN,
  OTHER_ALLERGEN_TERMS,
  SAFE_ORIGIN_STEMS,
  SAFE_PREFIX_PARTS,
  TRACE_PHRASES,
  UNCLEAR_EXPLANATIONS,
  UNCLEAR_TERMS,
  WHEAT_TERMS,
  type TermRule,
  type UnclearGroup,
} from './terms';
import type {
  AllergenId,
  EngineInput,
  EngineResult,
  ExtraId,
  Finding,
  Highlight,
  HighlightType,
  UncertainReason,
  UserProfile,
} from './types';

export const LOW_CONFIDENCE_THRESHOLD = 0.8;

export const MESSAGES = {
  safeFooter: 'Tarkista aina myös pakkaus – reseptit voivat muuttua',
  uncertainRead:
    'Kuvaa ei saatu luettua täysin varmasti. Tarkista epäselvät kohdat pakkauksesta tai ota uusi lähikuva.',
  uncertainWithRed: 'Tekstin luku ei ole täysin varma – tarkista korostetut kohdat.',
  noData: 'Ota kuva tuoteselosteesta tai syötä ainesosat käsin.',
} as const;

const UNCERTAIN_TOKEN = /\[\s*ep[äa]selv[äa]\s*\]/g;
const WHEAT_IN_TEXT = /vehn[äa](?!t[oö]n|tt[oö]m)|wheat|(?<![a-z])vete|speltt?i|durum/;
const ENGLISH_SAFE_WORDS = ['corn', 'maize', 'potato', 'rice', 'tapioca', 'cassava', 'pea', 'apple', 'wine', 'beet', 'cane', 'birch'];
const GLUTEN_FREE_WORD = /gluteenit(on|tom)|gluten[ -]?free/;

interface Match {
  ns: number;
  ne: number;
  word: WordRange;
}

// ---------------------------------------------------------------------------
// Matching helpers
// ---------------------------------------------------------------------------

function findMatches(t: string, rule: TermRule): Match[] {
  const re = new RegExp(rule.pattern, 'g');
  const out: Match[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(t)) !== null) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    const ns = m.index;
    const ne = ns + m[0].length;
    if (rule.wordStart && isWordChar(t, ns - 1)) continue;
    const word = wordAround(t, ns, ne);
    if (rule.wordEnd && word.end !== ne) continue;
    if (rule.excludePrefixes) {
      const prefix = t.slice(word.start, ns).replace(/-/g, '');
      if (rule.excludePrefixes.some((p) => prefix.endsWith(p))) continue;
    }
    if (rule.excludeWord && new RegExp(rule.excludeWord).test(t.slice(word.start, word.end))) continue;
    out.push({ ns, ne, word });
  }
  return out;
}

function overlaps(a: { start: number; end: number }, b: { start: number; end: number }): boolean {
  return a.start < b.end && b.start < a.end;
}

function within(pos: number, r: { start: number; end: number }): boolean {
  return pos >= r.start && pos < r.end;
}

/** Can `prefix` be fully built from safe prefix parts? ("omenaviini" = omena + viini) */
function isSafePrefix(prefix: string, extraStems: string[] = []): boolean {
  const p = prefix.replace(/[-']/g, '');
  if (p.length === 0) return false;
  const parts = [...SAFE_PREFIX_PARTS, ...SAFE_ORIGIN_STEMS, ...extraStems].sort(
    (a, b) => b.length - a.length,
  );
  const memo = new Map<number, boolean>();
  const go = (i: number): boolean => {
    if (i === p.length) return true;
    if (memo.has(i)) return memo.get(i)!;
    let ok = false;
    for (const part of parts) {
      if (p.startsWith(part, i) && go(i + part.length)) {
        ok = true;
        break;
      }
    }
    memo.set(i, ok);
    return ok;
  };
  return go(0);
}

type OriginVerdict = 'SAFE' | 'WHEAT' | 'UNKNOWN' | 'NONE';

const NEUTRAL_ITEM =
  /^(e ?-?\d{3,4}[a-z]?|luomu|eu|ei-eu|eu ja ei-eu|gmo-vapaa|vähintään|\d+([.,]\d+)? ?%)$/;

/** Evaluate an explanatory parenthesis: "(maissi, peruna)", "(vehnä)", "(E420)". */
function parenVerdict(content: string, extraStems: string[]): OriginVerdict {
  if (UNCERTAIN_TOKEN_TEST(content)) return 'UNKNOWN';
  const items = content
    .split(/[,;/]| ja | tai | and | or /)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  let sawOrigin = false;
  let allSafe = true;
  for (const item of items) {
    if (WHEAT_IN_TEXT.test(item)) return 'WHEAT';
    const stems = [...SAFE_ORIGIN_STEMS, ...extraStems];
    const words = item.split(/[\s-]+/);
    const safe = words.some((w) => stems.some((s) => w.startsWith(s)));
    if (safe) {
      sawOrigin = true;
      continue;
    }
    if (NEUTRAL_ITEM.test(item)) continue;
    // Something that is neither a safe origin nor neutral, e.g. "vilja" or "kasvi".
    sawOrigin = true;
    allSafe = false;
  }
  if (!sawOrigin) return 'NONE';
  return allSafe ? 'SAFE' : 'UNKNOWN';
}

function UNCERTAIN_TOKEN_TEST(s: string): boolean {
  return /\[\s*ep[äa]selv[äa]\s*\]/.test(s);
}

// ---------------------------------------------------------------------------
// Profile helpers
// ---------------------------------------------------------------------------

function wheatActive(p: UserProfile): boolean {
  return p.allergens.includes('wheat') || p.allergens.includes('gluten');
}

function glutenGrainsActive(p: UserProfile): boolean {
  return p.allergens.includes('gluten') || (wheatActive(p) && p.wheatStrictness === 'CELIAC_GLUTEN_FREE');
}

function isAllergenActive(p: UserProfile, a: AllergenId): boolean {
  if (a === 'wheat') return wheatActive(p);
  if (a === 'gluten') return glutenGrainsActive(p);
  return p.allergens.includes(a);
}

function isCeliac(p: UserProfile): boolean {
  return p.wheatStrictness === 'CELIAC_GLUTEN_FREE';
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export function evaluateIngredients(input: EngineInput, profile: UserProfile): EngineResult {
  const raw = input.text ?? '';
  const norm = normalizeIngredients(raw);
  const t = norm.text;
  const findings: Finding[] = [];

  const toOrig = (start: number, end: number): [number, number] => toOriginalRange(norm, start, end);
  const slice = (r: WordRange) => t.slice(r.start, r.end);

  // 1) Uncertainty tokens -------------------------------------------------------------
  const uncertainTokens: WordRange[] = [];
  for (const m of t.matchAll(UNCERTAIN_TOKEN)) {
    uncertainTokens.push({ start: m.index!, end: m.index! + m[0].length });
  }
  const touchesUncertain = (r: WordRange): boolean =>
    uncertainTokens.some(
      (u) =>
        (u.end <= r.start && r.start - u.end <= 1 && (u.end === r.start || t[u.end] === '-')) ||
        (u.start >= r.end && u.start - r.end <= 1 && (u.start === r.end || t[r.end] === '-')),
    );

  // 2) "May contain" spans ------------------------------------------------------------
  const traceSpans: WordRange[] = [];
  for (const m of t.matchAll(new RegExp(TRACE_PHRASES, 'g'))) {
    const start = m.index!;
    let end = t.length;
    for (let i = start + m[0].length; i < t.length; i++) {
      const ch = t[i];
      if (ch === ';' || (ch === '.' && (i + 1 >= t.length || t[i + 1] === ' ') && !/\d/.test(t[i - 1] ?? ''))) {
        end = i;
        break;
      }
    }
    traceSpans.push({ start, end });
  }
  const inTrace = (pos: number) => traceSpans.some((s) => within(pos, s));

  // Words already decided by a stronger rule.
  const containsWords: WordRange[] = [];

  const addAllergenFinding = (m: Match, allergen: AllergenId, explanation: string) => {
    const [s, e] = toOrig(m.word.start, m.word.end);
    if (inTrace(m.ns)) {
      if (profile.traceSetting === 'ALLOW') {
        findings.push({
          kind: 'TRACE',
          severity: 'INFO',
          label: slice(m.word),
          allergen,
          explanation: 'Kontaminaatioriski – sallittu asetuksissa.',
          start: s,
          end: e,
        });
      } else {
        findings.push({
          kind: 'TRACE',
          severity: profile.traceSetting === 'RED' ? 'RED' : 'ORANGE',
          label: slice(m.word),
          allergen,
          explanation: `Saattaa sisältää: ${ALLERGEN_LABELS_FI[allergen]} (kontaminaatioriski).`,
          start: s,
          end: e,
        });
      }
      return;
    }
    containsWords.push(m.word);
    findings.push({
      kind: 'CONTAINS',
      severity: 'RED',
      label: slice(m.word),
      allergen,
      explanation,
      start: s,
      end: e,
    });
  };

  const prevWordsText = (ws: number, count: number): string => {
    let pos = ws;
    const words: string[] = [];
    for (let i = 0; i < count; i++) {
      const w = previousWord(t, pos);
      if (!w) break;
      words.push(t.slice(w.start, w.end));
      pos = w.start;
    }
    return words.join(' ');
  };

  // 3) Category A – certain wheat ------------------------------------------------------
  if (wheatActive(profile)) {
    for (const rule of WHEAT_TERMS) {
      for (const m of findMatches(t, rule)) {
        const w = slice(m.word);
        // Celiac exception: "gluteeniton vehnätärkkelys" is legally gluten-free (≤20 mg/kg).
        if (
          isCeliac(profile) &&
          !profile.allergens.includes('wheat') &&
          /vehnätärkkel|wheat starch/.test(w + ' ' + t.slice(m.word.end, m.word.end + 8)) &&
          GLUTEN_FREE_WORD.test(prevWordsText(m.word.start, 2) + ' ' + w)
        ) {
          const [s, e] = toOrig(m.word.start, m.word.end);
          containsWords.push(m.word);
          findings.push({
            kind: 'SAFE_EXCEPTION',
            severity: 'GREEN',
            label: w,
            allergen: 'gluten',
            explanation:
              'Gluteeniton vehnätärkkelys täyttää EU:n gluteenittomuusrajan (≤ 20 mg/kg), mutta sisältää vehnää.',
            start: s,
            end: e,
          });
          continue;
        }
        // "korppujauho (riisi, maissi)" / "korppujauho (vehnätön)" – breadcrumbs specified as wheat-free.
        if (/korppujauh/.test(w)) {
          const paren = followingParen(t, m.word.end);
          const inner = paren ? t.slice(paren.innerStart, paren.innerEnd) : '';
          if (
            paren &&
            (/vehnät(ön|tö|tt)/.test(inner) || parenVerdict(inner, NON_WHEAT_FLOUR_STEMS) === 'SAFE') &&
            !WHEAT_IN_TEXT.test(inner.replace(/vehnät(ön|tö|tt)\S*/g, ''))
          ) {
            const [s, e] = toOrig(m.word.start, paren.end);
            containsWords.push({ start: m.word.start, end: paren.end });
            findings.push({
              kind: 'SAFE_EXCEPTION',
              severity: 'GREEN',
              label: t.slice(m.word.start, paren.end),
              explanation: 'Korppujauho on täsmennetty vehnättömäksi.',
              start: s,
              end: e,
            });
            continue;
          }
        }
        addAllergenFinding(m, 'wheat', 'Sisältää vehnää.');
      }
    }
  }

  // 4) Other gluten grains -------------------------------------------------------------
  if (glutenGrainsActive(profile)) {
    for (const rule of GLUTEN_GRAIN_TERMS) {
      for (const m of findMatches(t, rule)) {
        const w = slice(m.word);
        if (/kaura|oat/.test(w) && GLUTEN_FREE_WORD.test(prevWordsText(m.word.start, 2) + ' ' + w)) {
          const [s, e] = toOrig(m.word.start, m.word.end);
          containsWords.push(m.word);
          findings.push({
            kind: 'SAFE_EXCEPTION',
            severity: 'GREEN',
            label: w,
            allergen: 'gluten',
            explanation: 'Gluteeniton kaura sopii useimmille keliaakikoille.',
            start: s,
            end: e,
          });
          continue;
        }
        addAllergenFinding(m, 'gluten', 'Sisältää gluteenia sisältävää viljaa.');
      }
    }
  }

  // 5) Other main allergens ------------------------------------------------------------
  for (const [allergen, rules] of Object.entries(OTHER_ALLERGEN_TERMS) as [AllergenId, TermRule[]][]) {
    if (!profile.allergens.includes(allergen)) continue;
    for (const rule of rules) {
      for (const m of findMatches(t, rule)) {
        addAllergenFinding(m, allergen, `Sisältää: ${ALLERGEN_LABELS_FI[allergen]}.`);
      }
    }
  }

  // 6) Category B – hidden wheat ------------------------------------------------------
  if (wheatActive(profile)) {
    const accepted: WordRange[] = []; // B word+paren ranges already handled
    for (const rule of UNCLEAR_TERMS) {
      for (const m of findMatches(t, rule)) {
        if (inTrace(m.ns)) continue;
        const matchRange = { start: m.ns, end: m.ne };
        if (accepted.some((a) => overlaps(a, matchRange))) continue;
        // Already decided as certain wheat / gluten in the same word.
        if (containsWords.some((c) => overlaps(c, m.word))) continue;

        const extraStems = rule.group === 'flour' || rule.group === 'malt' ? NON_WHEAT_FLOUR_STEMS : [];
        const prefix = t.slice(m.word.start, m.ns);
        const paren = followingParen(t, m.word.end);
        const prev = previousWord(t, m.word.start);
        const prevText = prev ? slice(prev) : '';

        let verdict: OriginVerdict = 'NONE';
        if (WHEAT_IN_TEXT.test(prefix)) verdict = 'WHEAT';
        if (paren && verdict === 'NONE') {
          verdict = parenVerdict(t.slice(paren.innerStart, paren.innerEnd), extraStems);
        }
        if (verdict === 'NONE' && prefix.replace(/-/g, '').length > 0) {
          verdict = isSafePrefix(prefix, extraStems) ? 'SAFE' : 'UNKNOWN';
        }
        if (verdict === 'NONE' && prev) {
          if (WHEAT_IN_TEXT.test(prevText)) verdict = 'WHEAT';
          else if (
            // Finnish genitive ("maissin tärkkelys") or English ("corn starch")
            (ENGLISH_SAFE_WORDS.includes(prevText) ||
              ([...SAFE_ORIGIN_STEMS, ...extraStems].some((s) => prevText.startsWith(s)) &&
                prevText.endsWith('n'))) &&
            !/^(muunnettu|modifioitu|modified)$/.test(prevText)
          ) {
            verdict = 'SAFE';
          }
        }
        if (touchesUncertain(m.word)) verdict = verdict === 'WHEAT' ? 'WHEAT' : 'UNKNOWN';

        const labelStart = prev && /^(muunnettu|modifioitu|modified)$/.test(prevText) ? prev.start : m.word.start;
        const rangeEnd = paren ? paren.end : m.word.end;
        const range = { start: labelStart, end: rangeEnd };
        accepted.push({ start: m.word.start, end: rangeEnd });
        const label = t.slice(range.start, range.end);
        const [s, e] = toOrig(range.start, range.end);

        if (verdict === 'WHEAT') {
          // Merge with the plain "vehnä" finding inside the parenthesis / previous word.
          const src = paren ? { start: paren.innerStart, end: paren.innerEnd } : prev;
          if (src) {
            const [ps, pe] = toOrig(src.start, src.end);
            for (let i = findings.length - 1; i >= 0; i--) {
              const f = findings[i];
              if (f.kind === 'CONTAINS' && f.allergen === 'wheat' && f.start >= ps && f.end <= pe) {
                findings.splice(i, 1);
              }
            }
          }
          containsWords.push(range);
          findings.push({
            kind: 'CONTAINS',
            severity: 'RED',
            label,
            allergen: 'wheat',
            explanation: 'Alkuperäksi on merkitty vehnä.',
            start: s,
            end: e,
          });
          continue;
        }

        if (verdict === 'SAFE') {
          findings.push({
            kind: 'SAFE_EXCEPTION',
            severity: 'GREEN',
            label,
            explanation: 'Turvallinen alkuperäkasvi mainittu.',
            start: s,
            end: e,
          });
          continue;
        }

        // Unresolved: NONE or UNKNOWN.
        if (isCeliac(profile) && CELIAC_SAFE_GROUPS.includes(rule.group)) {
          findings.push({
            kind: 'INFO',
            severity: 'INFO',
            label,
            explanation: celiacInfo(rule.group),
            start: s,
            end: e,
          });
          continue;
        }
        findings.push({
          kind: 'UNCLEAR_ORIGIN',
          severity: 'RED',
          label,
          allergen: 'wheat',
          explanation: UNCLEAR_EXPLANATIONS[rule.group],
          start: s,
          end: e,
        });
      }
    }
  }

  // 7) Extras (ORANGE) -----------------------------------------------------------------
  for (const extra of profile.extras) {
    for (const rule of EXTRA_TERMS[extra] ?? []) {
      for (const m of findMatches(t, rule)) {
        if (inTrace(m.ns)) continue;
        pushExtra(findings, toOrig, slice(m.word), m.word, extra, `Lisäsuodatin: ${EXTRA_LABELS_FI[extra]}.`);
      }
    }
  }
  for (const word of profile.customAvoid) {
    const rule = customRule(word);
    if (!rule) continue;
    for (const m of findMatches(t, rule)) {
      if (inTrace(m.ns)) continue;
      pushExtra(findings, toOrig, slice(m.word), m.word, 'custom', `Oma vältettävä: ${word.trim()}.`);
    }
  }

  // 8) Uncertain tokens as findings -----------------------------------------------------
  for (const u of uncertainTokens) {
    const [s, e] = toOrig(u.start, u.end);
    findings.push({
      kind: 'UNCERTAIN_TEXT',
      severity: 'ORANGE',
      label: '[epäselvä]',
      explanation: 'Tätä kohtaa ei saatu luettua varmasti.',
      start: s,
      end: e,
    });
  }

  // 9) Structured data from the product database ---------------------------------------
  applyTags(findings, profile, input);

  // 10) Uncertainty --------------------------------------------------------------------
  const uncertainReasons = detectUncertainty(input, t, uncertainTokens.length);

  return compose(dedupe(findings), uncertainReasons, raw.trim().length === 0);
}

function celiacInfo(group: UnclearGroup): string {
  if (group === 'hydrolysate' || group === 'polyol') {
    return 'Tärkkelyshydrolysaatit (myös vehnästä valmistetut) luokitellaan EU:ssa gluteenittomiksi.';
  }
  return 'Vehnäperäisyys pitäisi EU:ssa merkitä selosteeseen – ei merkintää.';
}

function pushExtra(
  findings: Finding[],
  toOrig: (s: number, e: number) => [number, number],
  label: string,
  word: WordRange,
  extra: ExtraId | 'custom',
  explanation: string,
) {
  const [s, e] = toOrig(word.start, word.end);
  findings.push({ kind: 'EXTRA', severity: 'ORANGE', label, extra, explanation, start: s, end: e });
}

/** Build a matcher for a user-entered word or E-code ("E621", "e 621", "hiiva"). */
export function customRule(word: string): TermRule | null {
  const w = word.trim().toLowerCase();
  if (w.length < 2) return null;
  const e = /^e[ -]?(\d{3,4})([a-z]?)$/.exec(w);
  if (e) return { pattern: `(?<![a-z0-9])e[ -]?${e[1]}${e[2]}(?![0-9])` };
  return { pattern: w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') };
}

function applyTags(findings: Finding[], profile: UserProfile, input: EngineInput) {
  const has = (a: AllergenId, kinds: Finding['kind'][]) =>
    findings.some(
      (f) =>
        kinds.includes(f.kind) &&
        (f.allergen === a ||
          ((a === 'wheat' || a === 'gluten') && (f.allergen === 'wheat' || f.allergen === 'gluten'))),
    );

  for (const tag of input.declaredAllergenTags ?? []) {
    const allergens = OFF_TAG_TO_ALLERGEN[tag];
    if (!allergens) continue;
    const active = allergens.find((a) => isAllergenActive(profile, a));
    if (!active) continue;
    if (has(active, ['CONTAINS', 'UNCLEAR_ORIGIN', 'SAFE_EXCEPTION', 'INFO', 'TRACE'])) continue;
    // "en:gluten" does not say which grain – for a wheat-only allergy it is unclear.
    const unclear = tag === 'en:gluten' && !glutenGrainsActive(profile);
    findings.push({
      kind: unclear ? 'UNCLEAR_ORIGIN' : 'CONTAINS',
      severity: 'RED',
      label: ALLERGEN_LABELS_FI[allergens[0]],
      allergen: active,
      explanation: unclear
        ? 'Tuotetietokannan mukaan tuote sisältää gluteenia – viljaa ei eritelty.'
        : 'Tuotetietokannan allergeenimerkinnän mukaan.',
      start: -1,
      end: -1,
    });
  }

  for (const tag of input.tracesTags ?? []) {
    const allergens = OFF_TAG_TO_ALLERGEN[tag];
    if (!allergens) continue;
    const active = allergens.find((a) => isAllergenActive(profile, a));
    if (!active || has(active, ['CONTAINS', 'TRACE'])) continue;
    const severity = profile.traceSetting === 'RED' ? 'RED' : profile.traceSetting === 'ORANGE' ? 'ORANGE' : 'INFO';
    findings.push({
      kind: 'TRACE',
      severity,
      label: ALLERGEN_LABELS_FI[allergens[0]],
      allergen: active,
      explanation: 'Tuotetietokannan mukaan saattaa sisältää pieniä määriä.',
      start: -1,
      end: -1,
    });
  }
}

export function detectUncertainty(input: EngineInput, t: string, tokenCount: number): UncertainReason[] {
  const reasons: UncertainReason[] = [];
  const fromImage = input.source === 'ocr' || input.source === 'vision';
  if (tokenCount > 0) reasons.push('UNCLEAR_TOKENS');
  if (input.isUncertain) reasons.push('FLAGGED_UNCERTAIN');
  if (fromImage && t.length > 0) {
    if (input.ocrConfidence !== undefined && input.ocrConfidence < LOW_CONFIDENCE_THRESHOLD) {
      reasons.push('LOW_CONFIDENCE');
    }
    if (looksTruncated(t)) reasons.push('TRUNCATED');
    if (t.length < 20 || t.split(' ').length < 3) reasons.push('TOO_SHORT');
  }
  return reasons;
}

/** Heuristic: text that ends mid-list or has unclosed brackets is probably cut off. */
export function looksTruncated(t: string): boolean {
  const s = t.trim();
  if (s.length === 0) return false;
  if (/[,(\-:/&]$/.test(s)) return true;
  if (/ (ja|sekä|tai)$/.test(s)) return true;
  const open = (s.match(/\(/g) ?? []).length;
  const close = (s.match(/\)/g) ?? []).length;
  return open > close;
}

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const out: Finding[] = [];
  for (const f of findings) {
    const key = f.start >= 0 ? `${f.kind}:${f.start}:${f.end}` : `${f.kind}:${f.allergen}:${f.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}

const HIGHLIGHT_PRIORITY: HighlightType[] = ['forbidden', 'unclear', 'trace', 'extra', 'uncertain', 'safe'];

function highlightType(f: Finding): HighlightType | null {
  switch (f.kind) {
    case 'CONTAINS':
      return 'forbidden';
    case 'UNCLEAR_ORIGIN':
      return 'unclear';
    case 'TRACE':
      return f.severity === 'INFO' ? null : 'trace';
    case 'EXTRA':
      return 'extra';
    case 'UNCERTAIN_TEXT':
      return 'uncertain';
    case 'SAFE_EXCEPTION':
      return 'safe';
    case 'INFO':
      return 'safe';
  }
}

export function buildHighlights(findings: Finding[]): Highlight[] {
  const candidates: Highlight[] = [];
  for (const f of findings) {
    const type = highlightType(f);
    if (!type || f.start < 0) continue;
    candidates.push({ start: f.start, end: f.end, type });
  }
  candidates.sort((a, b) => HIGHLIGHT_PRIORITY.indexOf(a.type) - HIGHLIGHT_PRIORITY.indexOf(b.type));
  const accepted: Highlight[] = [];
  for (const c of candidates) {
    if (!accepted.some((a) => overlaps(a, c))) accepted.push(c);
  }
  return accepted.sort((a, b) => a.start - b.start);
}

function uniq(labels: string[]): string[] {
  return [...new Set(labels)];
}

function compose(findings: Finding[], uncertainReasons: UncertainReason[], empty: boolean): EngineResult {
  const highlights = buildHighlights(findings);
  const uncertainRead = uncertainReasons.length > 0;
  const of = (kind: Finding['kind'], severity: Finding['severity']) =>
    uniq(findings.filter((f) => f.kind === kind && f.severity === severity).map((f) => f.label));

  const contains = of('CONTAINS', 'RED');
  const unclear = of('UNCLEAR_ORIGIN', 'RED');
  const traceRed = of('TRACE', 'RED');
  const extras = of('EXTRA', 'ORANGE');
  const traceOrange = of('TRACE', 'ORANGE');

  const warnings: string[] = [];
  const base = { findings, highlights, uncertainRead, uncertainReasons };

  if (contains.length > 0 || unclear.length > 0 || traceRed.length > 0) {
    if (uncertainRead) warnings.push(MESSAGES.uncertainWithRed);
    if (contains.length > 0) {
      if (unclear.length > 0) warnings.push(`Lisäksi epäselvä alkuperä: ${unclear.join(', ')}`);
      if (traceRed.length > 0) warnings.push(`Saattaa sisältää: ${traceRed.join(', ')}`);
      return { ...base, light: 'RED', status: 'CONTAINS', headline: `SISÄLTÄÄ: ${contains.join(', ')}`, warnings };
    }
    if (unclear.length > 0) {
      if (traceRed.length > 0) warnings.push(`Saattaa sisältää: ${traceRed.join(', ')}`);
      return {
        ...base,
        light: 'RED',
        status: 'UNCLEAR_ORIGIN',
        headline: `VAROITUS – EPÄSELVÄ ALKUPERÄ: ${unclear.join(', ')}`,
        subline: 'Ei mainintaa, onko vehnätön.',
        warnings,
      };
    }
    return {
      ...base,
      light: 'RED',
      status: 'TRACE_RED',
      headline: `SAATTAA SISÄLTÄÄ: ${traceRed.join(', ')}`,
      subline: 'Kontaminaatioriski – asetuksissa merkitty punaiseksi.',
      warnings,
    };
  }

  if (empty) {
    return { ...base, light: 'GREY', status: 'NO_DATA', headline: 'AINESOSATIETOJA EI LÖYTYNYT', subline: MESSAGES.noData, warnings };
  }

  if (extras.length > 0 || traceOrange.length > 0 || uncertainRead) {
    if (uncertainRead) warnings.push(MESSAGES.uncertainRead);
    if (extras.length > 0) {
      if (traceOrange.length > 0) warnings.push(`Saattaa sisältää: ${traceOrange.join(', ')}`);
      return { ...base, light: 'ORANGE', status: 'EXTRA', headline: `SISÄLTÄÄ: ${extras.join(', ')}`, subline: 'Valitsemasi lisäsuodatin.', warnings };
    }
    if (traceOrange.length > 0) {
      return {
        ...base,
        light: 'ORANGE',
        status: 'TRACE_ORANGE',
        headline: `SAATTAA SISÄLTÄÄ: ${traceOrange.join(', ')}`,
        subline: 'Kontaminaatioriski.',
        warnings,
      };
    }
    return {
      ...base,
      light: 'ORANGE',
      status: 'UNCERTAIN_READ',
      headline: 'EPÄVARMA LUKU',
      subline: MESSAGES.uncertainRead,
      warnings: [],
    };
  }

  return {
    ...base,
    light: 'GREEN',
    status: 'SAFE',
    headline: 'SOPII VALITTUUN RUOKAVALIOON',
    footerNote: MESSAGES.safeFooter,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Family profiles: evaluate once per profile, show the worst result first.
// ---------------------------------------------------------------------------

const LIGHT_RANK: Record<EngineResult['light'], number> = { RED: 3, ORANGE: 2, GREY: 1, GREEN: 0 };

export interface ProfileResult {
  profile: UserProfile;
  result: EngineResult;
}

export function evaluateForProfiles(input: EngineInput, profiles: UserProfile[]): ProfileResult[] {
  return profiles
    .map((profile) => ({ profile, result: evaluateIngredients(input, profile) }))
    .sort((a, b) => LIGHT_RANK[b.result.light] - LIGHT_RANK[a.result.light]);
}

export type { Normalized };
