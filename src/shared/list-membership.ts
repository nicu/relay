// Who's in My work, Triage and the sidebar's epics, decided here from an
// issue as Jira answers: what those lists' JQL says (main/jira/jql.ts,
// shared/involvement.ts), so a sync can keep them from what changed alone
// (docs/data-layer.md › Changed, and the full pass). Pure.

import { DAY_MS } from './calendar';
import { issueTypeKind } from './workflow';

/** The lists kept from one search of what changed. */
export type KeptList = 'assigned' | 'triage' | 'epics';

/** At most this many in each: enough for any site, and a stop. */
export const LIST_MAX: Record<KeptList, number> = {
  assigned: 1000,
  triage: 500,
  epics: 200,
};

/** What membership reads of an issue. */
export interface ListedIssue {
  projectKey: string;
  assigneeId: string | null;
  /** A parent, an epic too. */
  hasParent: boolean;
  type: { id?: string; name: string };
  done: boolean;
  updatedAt: number;
}

/** What the lists are asked for. */
export interface ListScope {
  me: string;
  projects: ReadonlySet<string>;
  keepDays: number;
  /** The epic types' ids: their names are translated. */
  epicTypes: ReadonlySet<string>;
  now: number;
}

/** Open, or changed within the sync window (`SYNC_DAYS`, `keptJql`). */
export const isKept = (
  issue: Pick<ListedIssue, 'done' | 'updatedAt'>,
  { keepDays, now }: Pick<ListScope, 'keepDays' | 'now'>,
) => !issue.done || issue.updatedAt >= now - keepDays * DAY_MS;

const isEpic = (
  { id, name }: ListedIssue['type'],
  epicTypes: ReadonlySet<string>,
) => (!!id && epicTypes.has(id)) || issueTypeKind(name) === 'epic';

/** Whether the issue is in `list`. */
export function isListed(
  list: KeptList,
  issue: ListedIssue,
  scope: ListScope,
): boolean {
  // `assignee = currentUser()`, kept.
  if (list === 'assigned')
    return issue.assigneeId === scope.me && isKept(issue, scope);
  if (issue.done || !scope.projects.has(issue.projectKey)) return false;
  const epic = isEpic(issue.type, scope.epicTypes);
  // `type = Epic`, open, in the projects.
  if (list === 'epics') return epic;
  // `assignee is EMPTY AND parent is EMPTY AND type != Epic`, likewise.
  return !epic && !issue.assigneeId && !issue.hasParent;
}

/** The list in Jira's order, at most its cap: ties stay as they were. */
export function inListOrder<T extends { createdAt: number; updatedAt: number }>(
  list: KeptList,
  issues: readonly T[],
): T[] {
  const order: Record<KeptList, (a: T, b: T) => number> = {
    assigned: (a, b) => b.updatedAt - a.updatedAt,
    triage: (a, b) => b.createdAt - a.createdAt,
    epics: (a, b) => a.createdAt - b.createdAt,
  };
  return [...issues].sort(order[list]).slice(0, LIST_MAX[list]);
}
