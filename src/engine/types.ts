/**
 * Shared domain types for the deterministic rule engine.
 * No UI or network code may live in src/engine – it must stay pure and unit-testable.
 */

export type AllergenId =
  | 'wheat'
  | 'gluten'
  | 'milk'
  | 'egg'
  | 'nuts'
  | 'peanut'
  | 'soy'
  | 'fish'
  | 'crustacean'
  | 'mollusc'
  | 'sesame'
  | 'celery'
  | 'mustard'
  | 'lupin'
  | 'sulphites';

export type WheatStrictness = 'STRICT_WHEAT_ALLERGY' | 'CELIAC_GLUTEN_FREE';

/** What to do with "Saattaa sisältää..." (may contain) statements. */
export type TraceSetting = 'RED' | 'ORANGE' | 'ALLOW';

export type ExtraId = 'lactose' | 'palm_oil' | 'sweeteners' | 'gelatin';

export type Tier = 'free' | 'plus';

export interface UserProfile {
  id: string;
  name: string;
  /** Main restrictions -> RED. */
  allergens: AllergenId[];
  wheatStrictness: WheatStrictness;
  traceSetting: TraceSetting;
  /** Extra filters -> ORANGE. */
  extras: ExtraId[];
  /** Free-form words or E-codes to avoid (ORANGE), e.g. "E621", "hiiva". */
  customAvoid: string[];
}

export type TextSource = 'database' | 'manual' | 'ocr' | 'vision';

export interface EngineInput {
  text: string | null | undefined;
  source: TextSource;
  /** 0..1 confidence reported by OCR / Vision. Only meaningful for ocr/vision sources. */
  ocrConfidence?: number;
  /** Uncertainty flag returned by the Vision fallback (is_uncertain). */
  isUncertain?: boolean;
  /** Open Food Facts traces_tags, e.g. ["en:gluten", "en:milk"]. */
  tracesTags?: string[];
  /** Open Food Facts allergens_tags – used as a safety net only. */
  declaredAllergenTags?: string[];
}

export type Light = 'RED' | 'ORANGE' | 'GREEN' | 'GREY';

export type ResultStatus =
  | 'CONTAINS'
  | 'UNCLEAR_ORIGIN'
  | 'TRACE_RED'
  | 'EXTRA'
  | 'TRACE_ORANGE'
  | 'UNCERTAIN_READ'
  | 'SAFE'
  | 'NO_DATA';

export type FindingKind =
  | 'CONTAINS'
  | 'UNCLEAR_ORIGIN'
  | 'TRACE'
  | 'EXTRA'
  | 'UNCERTAIN_TEXT'
  | 'SAFE_EXCEPTION'
  | 'INFO';

export type FindingSeverity = 'RED' | 'ORANGE' | 'GREEN' | 'INFO';

export interface Finding {
  kind: FindingKind;
  severity: FindingSeverity;
  /** Lower-case display label, e.g. "vehnäjauho" or "maltodekstriini (maissi)". */
  label: string;
  allergen?: AllergenId;
  extra?: ExtraId | 'custom';
  /** Short Finnish explanation for the user. */
  explanation: string;
  /** Range in the ORIGINAL text (end exclusive). -1 when not tied to the text (e.g. traces_tags). */
  start: number;
  end: number;
}

export type HighlightType = 'forbidden' | 'unclear' | 'extra' | 'trace' | 'uncertain' | 'safe';

export interface Highlight {
  start: number;
  end: number;
  type: HighlightType;
}

export type UncertainReason =
  | 'LOW_CONFIDENCE'
  | 'UNCLEAR_TOKENS'
  | 'FLAGGED_UNCERTAIN'
  | 'TRUNCATED'
  | 'TOO_SHORT';

export interface EngineResult {
  light: Light;
  status: ResultStatus;
  headline: string;
  subline?: string;
  /** Extra warnings to show under the headline (e.g. uncertain read). */
  warnings: string[];
  findings: Finding[];
  highlights: Highlight[];
  uncertainRead: boolean;
  uncertainReasons: UncertainReason[];
  /** Standard footer, shown on GREEN. */
  footerNote?: string;
}
