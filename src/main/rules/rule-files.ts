// Rules from and to files, as data: what an import would do and what an
// export is called. Pure; picking the file is the caller's.

import type { RulesImportPreview } from '../../shared/commands';
import type { IssueStatus } from '../../shared/data/models';
import { ruleStatuses, type Rule } from '../../shared/rules/model';
import { isEqual } from '../../shared/equal';

/** A rules file's name: the rule's, or the list's. */
export const exportFileName = (chosen: Rule[]) =>
  chosen.length === 1
    ? `${chosen[0].name.replace(/[^\w -]+/g, '').trim() || 'rule'}.json`
    : 'relay-rules.json';

const withoutBuiltIn = (rule: Rule) => ({ ...rule, builtIn: undefined });

/** The names of a rule's statuses this site doesn't have. */
function unknownStatuses(rule: Rule, known: IssueStatus[]) {
  if (known.length === 0) return [];
  const isKnown = (status: { id: string; name: string }) =>
    known.some(
      (k) =>
        k.id === status.id ||
        k.name.toLowerCase() === status.name.toLowerCase(),
    );
  return [
    ...new Set(
      ruleStatuses(rule)
        .filter((status) => !isKnown(status))
        .map((status) => status.name),
    ),
  ];
}

/** What importing `incoming` does to the saved rules, rule by rule. */
export function importEntries(
  incoming: Rule[],
  saved: Rule[],
  known: IssueStatus[],
): RulesImportPreview['entries'] {
  const current = new Map(saved.map((rule) => [rule.id, rule]));
  return incoming.map((rule) => {
    const existing = current.get(rule.id);
    return {
      rule,
      state: !existing
        ? 'new'
        : isEqual(withoutBuiltIn(existing), withoutBuiltIn(rule))
          ? 'unchanged'
          : 'replaces',
      unknownStatuses: unknownStatuses(rule, known),
    };
  });
}
