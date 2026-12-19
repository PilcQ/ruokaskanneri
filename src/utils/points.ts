import type { OwnCorrection } from '@/services/ownCorrections';

/** Points per contribution an admin approved for everyone. Rejected ones give nothing and take nothing. */
export const POINTS_PER_APPROVED = 10;

export function contributionPoints(corrections: Pick<OwnCorrection, 'status'>[]): number {
  return corrections.filter((c) => c.status === 'approved').length * POINTS_PER_APPROVED;
}
