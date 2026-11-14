import type { Handover } from '../../shared/handover';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * The handover before the user's own day off, on `date` (YYYY-MM-DD): who
 * waits on which of their open issues, and a comment for each
 * (shared/handover.ts).
 */
export function useHandover(date: string): ReadResult<Handover> {
  return useDataQuery('handover', { date });
}
