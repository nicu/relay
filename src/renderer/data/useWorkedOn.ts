import { NOT_WORKED_ON, type WorkedOn } from '../../shared/worked-on';
import { useDataQuery } from './useDataQuery';

const NO_PARAMS = {};

/**
 * The issues the user worked on this week, this month and last month (the
 * filter bar's Worked on); none until the read arrives.
 */
export function useWorkedOn(): WorkedOn {
  return useDataQuery('workedOn', NO_PARAMS).data ?? NOT_WORKED_ON;
}
