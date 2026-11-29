import type { RuleCheck } from '../../shared/rules/check';
import type { Rule } from '../../shared/rules/model';
import { topics } from '../../shared/data/topics';
import { QUERY_READS } from '../../shared/data/queries';
import { useCommandRead } from './useCommandRead';
import type { ReadResult } from './useDataQuery';

/** How long edits rest before the check runs again. */
const SETTLE_DELAY = 300;

/**
 * The editor's Heads-up (docs/rules.md › Heads-up): `draft` in its place in
 * the list (`replaces` the saved rule it edits; a new rule goes first)
 * against every other rule as saved (`rules.check`), again once edits
 * settle and when rules or Inbox change.
 */
export function useRuleCheck(
  draft: Rule,
  replaces: string | undefined,
): ReadResult<RuleCheck> {
  return useCommandRead(
    'rules.check',
    { rule: draft, ...(replaces ? { replaces } : {}) },
    {
      topic: topics.rules(),
      // What the rules run over: they and Inbox as stored.
      reads: [...QUERY_READS.rules, ...QUERY_READS.inbox],
      settle: SETTLE_DELAY,
    },
  );
}
