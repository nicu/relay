import type { ReleaseReadinessPage } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * A release's readiness and notes draft (query `releaseReadiness`); with no
 * release (`''`), an empty answer.
 */
export function useReleaseReadiness(
  project: string,
  release: string,
): ReadResult<ReleaseReadinessPage> {
  return useDataQuery('releaseReadiness', { project, release });
}
