import type { RulesData } from '../../shared/data/rules';
import type { RuleRunEntry } from '../../shared/rules/run';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';
import { itemsOf } from './client';

/** Every rule in list order, with match counts (Keep history for), and recent runs. */
export function useRules(): ReadResult<RulesData> {
  return useDataQuery('rules', NO_PARAMS);
}

/** The newest applied runs one rule matched in, newest first. */
export function useRuleRuns(id: string, limit = 1): ReadResult<RuleRunEntry[]> {
  return useDataQuery('ruleRuns', { id, limit }, itemsOf);
}
