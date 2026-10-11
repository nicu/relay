import { useMemo } from 'react';
import type { RuleHitEntry } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';

/** One rule's matches over the last 30 days, newest first. */
export function useRuleHits(ruleId: string): ReadResult<RuleHitEntry[]> {
  const params = useMemo(() => ({ ruleId }), [ruleId]);
  return useDataQuery('ruleHits', params);
}
