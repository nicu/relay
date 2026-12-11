import type { RulesData } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/** Every rule in list order, with match counts (the sync window), and recent runs. */
export function useRules(): ReadResult<RulesData> {
  return useDataQuery('rules', NO_PARAMS);
}
