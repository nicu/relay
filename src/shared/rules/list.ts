// The Rules page's list as data: which rules a filter shows, in what order.

import type { RuleEntry } from '../data/rules';
import { isForIssues, ruleKind, type Rule } from './model';

export type RulesFilter = 'all' | 'needs_me' | 'hide' | 'act';

export const matchesRulesFilter = (rule: Rule, filter: RulesFilter) =>
  filter === 'all' || ruleKind(rule) === filter;

/** A row of the list: a rule, or the For specific issues heading. */
export type RuleListRow =
  | { kind: 'rule'; entry: RuleEntry }
  | { kind: 'section'; title: string; count: number };

/**
 * What a filter shows: rules for specific issues sit under the rest, in
 * their own section. `shown` is the rules alone, `rows` the list's rows.
 */
export function ruleListRows(
  entries: readonly RuleEntry[],
  filter: RulesFilter,
) {
  const listed = entries.filter((e) => matchesRulesFilter(e.rule, filter));
  const general = listed.filter((e) => !isForIssues(e.rule));
  const specific = listed.filter((e) => isForIssues(e.rule));
  const row = (entry: RuleEntry): RuleListRow => ({ kind: 'rule', entry });
  const rows: RuleListRow[] = [
    ...general.map(row),
    ...(specific.length > 0
      ? [
          {
            kind: 'section' as const,
            title: 'For specific issues',
            count: specific.length,
          },
        ]
      : []),
    ...specific.map(row),
  ];
  return { shown: [...general, ...specific], rows };
}

/** What deleting a rule keeps. */
export const ruleDeleteText = (rule: Pick<Rule, 'name'>) =>
  `“${rule.name}” will stop running. Its past matches stay in the log.`;

/** An imported rule that needs a look: the statuses this site lacks. */
export const unknownStatusesText = (names: readonly string[]) =>
  names.length > 0
    ? `Unknown here: ${names.join(', ')}. It arrives turned off.`
    : undefined;
