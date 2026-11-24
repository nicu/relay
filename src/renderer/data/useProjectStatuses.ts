import type { ProjectStatuses } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/**
 * Statuses of the projects the user has issues in, for the rule editor.
 * `select` (a stable function) derives what the caller needs once per read.
 */
export function useProjectStatuses<S = ProjectStatuses[]>(
  select?: (projects: ProjectStatuses[]) => S,
): ReadResult<S> {
  return useDataQuery('projectStatuses', NO_PARAMS, select);
}
