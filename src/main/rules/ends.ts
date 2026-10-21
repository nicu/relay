// Rules that turn themselves off (docs/rules.md › Options, Ends): after their
// first match, once their issues are done, or on a date. Pure: the service
// decides when to ask and writes the result.

import type { StatusCategory } from '../../shared/data/models';
import { ruleIssueKeys, type Rule } from '../../shared/rules/model';
import type { RunResult } from '../../shared/rules/run';

/** The rules ending after their first match that matched in this run. */
export function endedByMatch(rules: Rule[], result: RunResult): Set<string> {
  const matched = new Set(
    result.subjects.flatMap((s) =>
      s.rules.filter((o) => o.matched).map((o) => o.ruleId),
    ),
  );
  return new Set(
    rules
      .filter(
        (r) =>
          r.enabled &&
          r.ends &&
          'after' in r.ends &&
          r.ends.after === 'match' &&
          matched.has(r.id),
      )
      .map((r) => r.id),
  );
}

/**
 * The rules due to end now: on a date at or before `today` (local, ISO), or
 * once every issue they're for is in status category Done. An issue not
 * stored (`categoryOf` undefined) isn't done.
 */
export function endedByState(
  rules: Rule[],
  today: string,
  categoryOf: (key: string) => StatusCategory | undefined,
): Set<string> {
  const due = (rule: Rule) => {
    if (!rule.enabled || !rule.ends) return false;
    if ('on' in rule.ends) return rule.ends.on <= today;
    if (rule.ends.after !== 'done') return false;
    const keys = ruleIssueKeys(rule);
    return keys.length > 0 && keys.every((k) => categoryOf(k) === 'done');
  };
  return new Set(rules.filter(due).map((r) => r.id));
}

/** The issues `endedByState` reads: those of rules ending once done. */
export function doneWatched(rules: Rule[]): string[] {
  return [
    ...new Set(
      rules.flatMap((r) =>
        r.enabled && r.ends && 'after' in r.ends && r.ends.after === 'done'
          ? ruleIssueKeys(r)
          : [],
      ),
    ),
  ];
}

/** The list with `ids` turned off and marked ended at `at`. */
export function endRules(rules: Rule[], ids: Set<string>, at: number): Rule[] {
  return rules.map((r) =>
    ids.has(r.id) ? { ...r, enabled: false, endedAt: at } : r,
  );
}
