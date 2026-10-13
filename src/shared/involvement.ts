// Who the user is on an issue, and the issue sets built on it, named once
// (docs/rules.md → Scope):
// - My work: assigned to the user, open or done within the keep window.
// - Involved: any role (assignee, reporter, watcher), the same window. What
//   rules look at; only a rule sends any of it to Needs me.

export type Role = 'assignee' | 'reporter' | 'watcher';

export const ROLE_LABELS: Record<Role, string> = {
  assignee: 'Assignee',
  reporter: 'Reporter',
  watcher: 'Watcher',
};

export const isRole = (value: unknown): value is Role =>
  typeof value === 'string' && Object.hasOwn(ROLE_LABELS, value);

/** The user's roles on an issue. */
export function rolesOf(
  issue: { assigneeId?: string; reporterId?: string; watching: boolean },
  me: string,
): Role[] {
  const roles: Role[] = [];
  if (issue.assigneeId === me) roles.push('assignee');
  if (issue.reporterId === me) roles.push('reporter');
  if (issue.watching) roles.push('watcher');
  return roles;
}

/** Unresolved, or resolved but changed within the last `keepDays` days. */
const keptJql = (keepDays: number) =>
  `(statusCategory != Done OR updated >= -${keepDays}d)`;

/** JQL: issues where the user has any role. */
export const INVOLVED_JQL =
  '(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser())';

/** JQL: the involved set within the keep window. */
export const involvedKeptJql = (keepDays: number) =>
  `${INVOLVED_JQL} AND ${keptJql(keepDays)}`;

/** JQL: My work, most recently updated first. */
export const myWorkJql = (keepDays: number) =>
  `assignee = currentUser() AND ${keptJql(keepDays)} ORDER BY updated DESC`;

/** JQL: My work's open issues (the Connected screen's count). */
export const MY_OPEN_WORK_JQL =
  'assignee = currentUser() AND statusCategory != Done';
