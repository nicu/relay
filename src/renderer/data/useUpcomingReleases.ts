import type { UpcomingRelease } from '../../shared/release-readiness';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** Every project's upcoming releases, merged by release (query `releases`): Go to Release. */
export function useUpcomingReleases(
  /** False: not read (Releases is off). */
  enabled = true,
): ReadResult<UpcomingRelease[]> {
  return useDataQuery('releases', {}, undefined, { enabled });
}
