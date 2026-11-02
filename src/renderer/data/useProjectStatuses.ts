import type { ProjectStatuses } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/**
 * Statuses of the projects the user has issues in, for the rule editor.
 * `select` (a stable function) derives what the caller needs once per read.
 */
export function useProjectStatuses<S = ProjectStatuses[]>(
  select?: (projects: ProjectStatuses[]) => S,
): ReadResult<S> {
  return useDataQuery('projectStatuses', NO_PARAMS, select);
}
