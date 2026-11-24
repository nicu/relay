import type { ChangeSet } from '../../shared/change-sets/model';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/**
 * Change sets waiting for review, oldest first (docs/plans/change-sets.md):
 * the review dialog's, and the sidebar's `N to review`.
 */
export function usePendingChangeSets(): ReadResult<ChangeSet[]> {
  return useDataQuery('changeSets', NO_PARAMS);
}
