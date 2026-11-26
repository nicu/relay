import type { PendingRuleAsk } from '../../shared/data/rules';
import { useDataQuery, type ReadResult } from './useDataQuery';
import { NO_PARAMS } from '../../shared/data/params';

/**
 * Rules' Jira actions waiting for the user, oldest first (docs/rules.md ›
 * Actions that ask first): reviewed with the change sets and MCP requests,
 * in their dialog and the sidebar's `N to review`.
 */
export function useRuleAsks(): ReadResult<PendingRuleAsk[]> {
  return useDataQuery('ruleAsks', NO_PARAMS);
}
