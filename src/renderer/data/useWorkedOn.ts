import type { WorkedOn } from '../../shared/worked-on';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/**
 * The issues the user worked on this week, this month and last month (the
 * filter bar's Worked on).
 */
export function useWorkedOn(): ReadResult<WorkedOn> {
  return useDataQuery('workedOn', NO_PARAMS);
}
