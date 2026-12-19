/**
 * Two-tier ingredient-label reader.
 *  Tier 1: the phone's own text recognition (Apple Vision / ML Kit), when the build has it.
 *  Tier 2: the cloud reader (Supabase Edge Function), when tier 1 is missing, fails or is unsure.
 * The result only feeds the editable text field; the rule engine makes every safety decision.
 */

import { assessOcrQuality, type OcrLine, type OcrQuality } from '@/ocr/quality';
import type { VisionImage, VisionTranscription } from '@/services/visionTranscribe';
import { VisionError } from '@/services/visionTranscribe';

export type ReadStage = 'reading' | 'refining';

export interface LabelReadSuccess {
  ok: true;
  text: string;
  source: 'ocr' | 'vision';
  ocrConfidence?: number;
  isUncertain: boolean;
  uncertainWords: string[];
  /** Set when the cloud reader could not be used and the phone's own read is shown instead. */
  cloudFailed?: VisionError['code'] | 'NOT_CONFIGURED';
  quality?: OcrQuality;
}

export interface LabelReadFailure {
  ok: false;
  reason: 'NO_TEXT' | 'UNAVAILABLE' | VisionError['code'];
}

export type LabelReadResult = LabelReadSuccess | LabelReadFailure;

export interface LabelReaderDeps {
  /** null when the build has no on-device recognizer (Expo Go, web). */
  native: ((uri: string) => Promise<{ lines: OcrLine[] }>) | null;
  /** null when Supabase is not configured. */
  cloud: ((image: VisionImage) => Promise<VisionTranscription>) | null;
  onStage?: (stage: ReadStage) => void;
}

export interface LabelImage {
  uri: string;
  /** Needed for tier 2. */
  vision: VisionImage | null;
}

export async function readIngredientLabel(image: LabelImage, deps: LabelReaderDeps): Promise<LabelReadResult> {
  let quality: OcrQuality | undefined;

  if (deps.native) {
    deps.onStage?.('reading');
    try {
      const { lines } = await deps.native(image.uri);
      quality = assessOcrQuality(lines);
      if (quality.acceptable) {
        return {
          ok: true,
          text: quality.text,
          source: 'ocr',
          ocrConfidence: quality.confidence,
          isUncertain: false,
          uncertainWords: [],
          quality,
        };
      }
    } catch {
      quality = undefined;
    }
  }

  const tier1Fallback = (cloudFailed: LabelReadSuccess['cloudFailed']): LabelReadResult | null =>
    quality && quality.text.length > 0
      ? {
          ok: true,
          text: quality.text,
          source: 'ocr',
          ocrConfidence: quality.confidence,
          // The phone itself judged this read poor: it must never count as certain.
          isUncertain: true,
          uncertainWords: [],
          cloudFailed,
          quality,
        }
      : null;

  if (!deps.cloud || !image.vision) {
    return tier1Fallback('NOT_CONFIGURED') ?? { ok: false, reason: deps.native ? 'NO_TEXT' : 'UNAVAILABLE' };
  }

  deps.onStage?.(deps.native ? 'refining' : 'reading');
  try {
    const r = await deps.cloud(image.vision);
    if (r.text.length === 0) return tier1Fallback(undefined) ?? { ok: false, reason: 'NO_TEXT' };
    return { ok: true, text: r.text, source: 'vision', isUncertain: r.isUncertain, uncertainWords: r.uncertainWords };
  } catch (e) {
    const code: VisionError['code'] = e instanceof VisionError ? e.code : 'SERVER';
    return tier1Fallback(code) ?? { ok: false, reason: code };
  }
}

export const STAGE_TEXT: Record<ReadStage, string> = {
  reading: 'Luetaan tuoteselostetta...',
  refining: 'Tarkennetaan tekstiä...',
};

export const FAILURE_TEXT: Record<LabelReadFailure['reason'], string> = {
  NO_TEXT: 'Kuvasta ei löytynyt tuoteselostetta. Ota uusi lähikuva ainesosaluettelosta hyvässä valossa.',
  UNAVAILABLE: 'Kuvanluku ei ole käytettävissä. Kirjoita ainesosat käsin.',
  LIMIT: 'Kuvanlukujen päiväraja on täynnä. Kirjoita ainesosat käsin tai yritä huomenna.',
  NETWORK: 'Yhteys ei toiminut. Tarkista verkkoyhteys ja yritä uudelleen, tai kirjoita ainesosat käsin.',
  REJECTED: 'Kuvaa ei voitu lukea. Ota uusi, tarkempi kuva pelkästä ainesosaluettelosta.',
  SERVER: 'Kuvanluku ei juuri nyt onnistunut. Yritä uudelleen tai kirjoita ainesosat käsin.',
};
