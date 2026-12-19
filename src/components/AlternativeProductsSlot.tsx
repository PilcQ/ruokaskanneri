import type { EngineResult } from '@/engine/types';

/**
 * Reserved slot for alternative (allergy-friendly, later possibly sponsored) products,
 * shown under a RED result. Intentionally renders nothing in the MVP.
 */
export function AlternativeProductsSlot(_props: { result: EngineResult; gtin?: string | null }) {
  return null;
}
