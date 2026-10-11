import type { RulesData } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Every rule in list order, with 30-day match counts, and recent runs. */
export function useRules(): ReadResult<RulesData> {
  return useDataQuery('rules', NO_PARAMS);
}
