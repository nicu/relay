import type { ChangeSet } from '../../shared/change-sets/model';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/**
 * Change sets waiting for review, oldest first (docs/plans/change-sets.md):
 * the review dialog's, and the title bar's `N to review`.
 */
export function usePendingChangeSets(): ReadResult<ChangeSet[]> {
  return useDataQuery('changeSets', NO_PARAMS);
}
