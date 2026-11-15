import type { Handover } from '../../shared/handover';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * The handover on `date` (YYYY-MM-DD), any day: who waits on which of the
 * user's open issues, and a comment for each (shared/handover.ts); the day
 * off it's for, when one is coming. Read by My work (its pills, the picked
 * issue's banner): off main's thread, in product knowledge's reader.
 */
export function useHandover(date: string): ReadResult<Handover> {
  return useDataQuery('handover', { date });
}
