import { isNativeOcrAvailable, recognizeNative } from '../../modules/ruoka-ocr';

import type { LabelReaderDeps } from '@/ocr/readLabel';
import type { SupabaseConfig } from '@/services/supabaseProducts';
import { transcribeWithVision } from '@/services/visionTranscribe';

/** Wires the real readers: on-device when the build has it, cloud when Supabase is configured. */
export function defaultReaderDeps(supabase: SupabaseConfig | null, onStage?: LabelReaderDeps['onStage']): LabelReaderDeps {
  return {
    native: isNativeOcrAvailable() ? recognizeNative : null,
    cloud: supabase ? (image) => transcribeWithVision(image, supabase) : null,
    onStage,
  };
}
