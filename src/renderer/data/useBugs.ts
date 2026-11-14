import type {
  BounceBacks,
  BugHotspots,
  BugRangeKind,
} from '../../shared/bug-evidence';
import { useDataQuery, type ReadResult } from './useDataQuery';

/**
 * A project's bug hot spots over a range: the files bug fixes changed and
 * bugs by component (a project page's Bugs view). From git and Jira as
 * stored, so offline too.
 */
export function useBugHotspots(
  projectKey: string,
  range: BugRangeKind,
): ReadResult<BugHotspots> {
  return useDataQuery('bugHotspots', { projectKey, range });
}

/** A project's bounce-backs over a range, the latest first. */
export function useBounceBacks(
  projectKey: string,
  range: BugRangeKind,
): ReadResult<BounceBacks> {
  return useDataQuery('bounceBacks', { projectKey, range });
}
