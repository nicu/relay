import type { ReleaseRoadmap } from '../../shared/data/queries';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** A release's issues and the epics holding them (query `releaseRoadmap`): its Timeline. */
export function useReleaseRoadmapData(
  release: string,
): ReadResult<ReleaseRoadmap> {
  return useDataQuery('releaseRoadmap', { release });
}
