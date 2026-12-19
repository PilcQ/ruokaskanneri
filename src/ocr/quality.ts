/**
 * Quality check for the on-device text read (tier 1).
 * Decides whether the phone's own reading is good enough or the photo should go to the
 * cloud reader (tier 2). It never decides food safety; the rule engine does that.
 */

export interface OcrLine {
  text: string;
  /** 0..1 from Apple Vision / ML Kit. */
  confidence?: number;
}

export type QualityReason =
  | 'NO_TEXT'
  | 'TOO_FEW_WORDS'
  | 'GARBAGE_CHARS'
  | 'LOW_CONFIDENCE'
  | 'LOW_CONFIDENCE_LINES'
  | 'NO_CONFIDENCE'
  | 'NO_LABEL_STRUCTURE';

export interface OcrQuality {
  text: string;
  /** Character-weighted mean of the line confidences; undefined if any line had none. */
  confidence?: number;
  wordCount: number;
  garbageRatio: number;
  hasLabelStructure: boolean;
  acceptable: boolean;
  reasons: QualityReason[];
}

export const QUALITY_LIMITS = {
  minWords: 5,
  maxGarbageRatio: 0.08,
  minConfidence: 0.8,
  /** A line below this is treated as badly read. */
  lowLineConfidence: 0.5,
  /** Share of letters that may sit on badly read lines. */
  maxLowLineShare: 0.1,
};

const LABEL_WORDS =
  /\b(ainesosat|ainekset|raaka-aineet|ingredienser|ingredients|zutaten|ingrédients|sisältää|saattaa sisältää|voi sisältää|kan innehålla)\b/i;

// Letters used in Finnish, Swedish, English and German labels, digits, and the punctuation
// found on ingredient lists. Everything else counts as a misread.
const NORMAL_CHAR = /[\p{L}\p{N}\s,.;:()[\]%\-–/*&+'"’!?°·]/u;

/** Joins the lines into one list. A hyphen at a line end is kept, so no word is silently merged. */
export function joinLines(lines: OcrLine[]): string {
  return lines
    .map((l) => l.text.trim())
    .filter((t) => t.length > 0)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function letterCount(s: string): number {
  return (s.match(/\p{L}/gu) ?? []).length;
}

export function assessOcrQuality(lines: OcrLine[]): OcrQuality {
  const text = joinLines(lines);
  const reasons: QualityReason[] = [];

  const visible = [...text].filter((ch) => !/\s/.test(ch));
  const garbage = visible.filter((ch) => !NORMAL_CHAR.test(ch)).length;
  const garbageRatio = visible.length === 0 ? 0 : garbage / visible.length;
  const wordCount = text.split(' ').filter((w) => letterCount(w) >= 2).length;
  const commas = (text.match(/,/g) ?? []).length;
  const hasLabelStructure = LABEL_WORDS.test(text) || commas >= 3;

  const withText = lines.filter((l) => l.text.trim().length > 0);
  let confidence: number | undefined;
  if (withText.length > 0 && withText.every((l) => typeof l.confidence === 'number')) {
    const weight = (l: OcrLine) => Math.max(1, l.text.trim().length);
    const total = withText.reduce((s, l) => s + weight(l), 0);
    confidence = withText.reduce((s, l) => s + (l.confidence as number) * weight(l), 0) / total;
  }

  if (text.length === 0) {
    reasons.push('NO_TEXT');
  } else {
    if (wordCount < QUALITY_LIMITS.minWords) reasons.push('TOO_FEW_WORDS');
    if (garbageRatio > QUALITY_LIMITS.maxGarbageRatio) reasons.push('GARBAGE_CHARS');
    if (confidence === undefined) {
      reasons.push('NO_CONFIDENCE');
    } else {
      if (confidence < QUALITY_LIMITS.minConfidence) reasons.push('LOW_CONFIDENCE');
      const letters = letterCount(text);
      const lowLetters = withText
        .filter((l) => (l.confidence as number) < QUALITY_LIMITS.lowLineConfidence)
        .reduce((s, l) => s + letterCount(l.text), 0);
      if (letters > 0 && lowLetters / letters > QUALITY_LIMITS.maxLowLineShare) reasons.push('LOW_CONFIDENCE_LINES');
    }
    if (!hasLabelStructure) reasons.push('NO_LABEL_STRUCTURE');
  }

  return { text, confidence, wordCount, garbageRatio, hasLabelStructure, acceptable: reasons.length === 0, reasons };
}
