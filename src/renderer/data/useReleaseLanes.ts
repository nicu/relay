import type { ReleaseLane } from '../../shared/release-lanes';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * Each release line's shipped, current and next (by semantic version), merged, in date
 * order (query `releaseLanes`): the Releases page.
 */
export function useReleaseLanes(): ReadResult<ReleaseLane[]> {
  return useDataQuery('releaseLanes', {});
}
