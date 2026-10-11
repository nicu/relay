import type { ProjectStatuses } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Statuses of the projects the user has issues in, for the rule editor. */
export function useProjectStatuses(): ReadResult<ProjectStatuses[]> {
  return useDataQuery('projectStatuses', NO_PARAMS);
}
