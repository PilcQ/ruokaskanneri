/**
 * Text normalisation that keeps a character map back to the original text,
 * so highlights can always be drawn on exactly what the user sees.
 */

export interface Normalized {
  /** Lower-case text, whitespace collapsed, line-break hyphenation joined. */
  text: string;
  /** map[i] = index in the original string of normalized char i. */
  map: number[];
}

const LETTER = /[a-z0-9åäöéèüõæøáàíóúñç]/;

export function isLetter(ch: string | undefined): boolean {
  return ch !== undefined && LETTER.test(ch);
}

/** Characters treated as part of a word (compound words, inflections). */
export function isWordChar(t: string, i: number): boolean {
  const ch = t[i];
  if (ch === undefined) return false;
  if (isLetter(ch) || ch === "'") return true;
  // A hyphen glued between letters is part of the compound ("glukoosi-fruktoosisiirappi").
  if (ch === '-') return isLetter(t[i - 1]) && isLetter(t[i + 1]);
  return false;
}

const DASHES = '\u2010\u2011\u2012\u2013\u2014\u2212';
const QUOTES = '\u2019\u2018\u02BC';

export function normalizeIngredients(input: string): Normalized {
  const out: string[] = [];
  const map: number[] = [];
  const s = input;
  let i = 0;

  while (i < s.length) {
    const ch = s[i];

    // Invisible / emphasis characters (OFF uses _vehnä_ for allergens, * for footnotes).
    if (ch === '\u00AD' || ch === '_' || ch === '*' || ch === '\u200B') {
      i++;
      continue;
    }

    // Hyphenation at a line break between letters: "vehnä-\njauho" -> "vehnäjauho".
    if (ch === '-' || DASHES.includes(ch)) {
      const m = /^[-\u2010\u2011][ \t]*\r?\n\s*/.exec(s.slice(i, i + 12));
      const prev = out[out.length - 1];
      const next = m ? s[i + m[0].length]?.toLowerCase() : undefined;
      if (m && isLetter(prev) && isLetter(next)) {
        i += m[0].length;
        continue;
      }
    }

    if (/\s/.test(ch)) {
      if (out.length > 0 && out[out.length - 1] !== ' ') {
        out.push(' ');
        map.push(i);
      }
      i++;
      continue;
    }

    let c = ch.toLowerCase();
    if (DASHES.includes(c)) c = '-';
    if (QUOTES.includes(c)) c = "'";
    if (c.length !== 1) c = c[0];
    out.push(c);
    map.push(i);
    i++;
  }

  // Trim a trailing space.
  if (out[out.length - 1] === ' ') {
    out.pop();
    map.pop();
  }
  return { text: out.join(''), map };
}

/** Map a normalized range [ns, ne) back to the original string. */
export function toOriginalRange(n: Normalized, ns: number, ne: number): [number, number] {
  if (n.map.length === 0) return [0, 0];
  const s = n.map[Math.max(0, Math.min(ns, n.map.length - 1))];
  const e = n.map[Math.max(0, Math.min(ne - 1, n.map.length - 1))] + 1;
  return [s, e];
}

export interface WordRange {
  start: number;
  end: number;
}

export function wordAround(t: string, ms: number, me: number): WordRange {
  let ws = ms;
  while (ws > 0 && isWordChar(t, ws - 1)) ws--;
  let we = me;
  while (we < t.length && isWordChar(t, we)) we++;
  return { start: ws, end: we };
}

/** The word immediately before position `ws` (skipping one space), or ''. */
export function previousWord(t: string, ws: number): WordRange | null {
  let i = ws - 1;
  while (i >= 0 && t[i] === ' ') i--;
  if (i < 0 || !isWordChar(t, i)) return null;
  const end = i + 1;
  while (i > 0 && isWordChar(t, i - 1)) i--;
  return { start: i, end };
}

/**
 * If a parenthesis follows the word (optionally after one space), return its inner range
 * and the index after the closing bracket. Unclosed brackets run to the end of the text.
 */
export function followingParen(
  t: string,
  we: number,
): { innerStart: number; innerEnd: number; end: number } | null {
  let i = we;
  if (t[i] === ' ') i++;
  if (t[i] !== '(' && t[i] !== '[') return null;
  // "[epäselvä]" is an uncertainty token, not an explanatory bracket.
  if (t.startsWith('[epäselvä]', i) || t.startsWith('[epaselva]', i)) return null;
  const open = t[i];
  const close = open === '(' ? ')' : ']';
  let depth = 0;
  for (let j = i; j < t.length; j++) {
    if (t[j] === open) depth++;
    else if (t[j] === close) {
      depth--;
      if (depth === 0) return { innerStart: i + 1, innerEnd: j, end: j + 1 };
    }
  }
  return { innerStart: i + 1, innerEnd: t.length, end: t.length };
}
