// Which issues a link menu offers: what's near the issue first, never itself
// or what's already linked that way.

import type { Issue, RelatedIssue } from './data/models';
import { isBlocksType, relationChoices } from './issue-relations';

type Choice = ReturnType<typeof relationChoices>[number];

/** Its epic's open issues, then `others`, then the epic's done ones. */
export function relationPool(
  siblings: readonly Issue[],
  others: readonly Issue[],
) {
  const open = (issue: Issue) => issue.status.category !== 'done';
  return [
    ...siblings.filter(open),
    ...others,
    ...siblings.filter((issue) => !open(issue)),
  ];
}

/** Not to offer for a relation: the issue itself, and what's linked this way. */
export function linkedKeys(
  key: string,
  related: readonly Pick<RelatedIssue, 'key' | 'relation'>[],
  relation: string,
) {
  return new Set([
    key,
    ...related
      .filter((item) => item.relation === relation)
      .map((item) => item.key),
  ]);
}

/** Those not in `skip`, each once, at most `max`. Adds them to `skip`. */
export function unlinkedIssues<T extends { key: string }>(
  issues: readonly T[],
  skip: Set<string>,
  max = Infinity,
) {
  const offered: T[] = [];
  for (const issue of issues) {
    if (skip.has(issue.key) || offered.length >= max) continue;
    skip.add(issue.key);
    offered.push(issue);
  }
  return offered;
}

/** The relation `issues.addBlocker` opens: "is blocked by", else the first. */
export function blockedByChoice(choices: readonly Choice[]) {
  return (
    choices.find((one) => isBlocksType(one.type) && one.side === 'inward') ??
    choices[0]
  );
}
