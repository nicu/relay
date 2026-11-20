import type { ReleasePage } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * One release across every project it's in (query `releasePage`): each
 * project's readiness, the totals, dates and progress (docs/plans/releases.md).
 */
export function useReleasePage(release: string): ReadResult<ReleasePage> {
  return useDataQuery('releasePage', { release });
}
