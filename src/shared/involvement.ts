// Who the user is on an issue, and the issue sets built on it, named once
// (docs/rules.md → Scope):
// - My work: assigned to the user, open or done within the keep window.
// - Involved: any role (assignee, reporter, watcher), the same window. What
//   rules look at; only a rule sends any of it to Inbox.
// - Mentioned: issues outside those roles where someone @mentioned the user
//   within the keep window. Rules look at them too.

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

/**
 * JQL: issues where the user has any role, or was the assignee within the
 * last `keepDays` days, so the change that took an issue off them still
 * arrives (Unassigned from me) whether or not they watch it.
 */
export const involvedJql = (keepDays: number) =>
  `(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser() OR assignee CHANGED FROM currentUser() AFTER -${keepDays}d)`;

/** JQL: the involved set within the keep window. */
export const involvedKeptJql = (keepDays: number) =>
  `${involvedJql(keepDays)} AND ${keptJql(keepDays)}`;

/**
 * JQL: issues whose comments, description or the given rich-text fields
 * (`customfield_10050`) may @mention the user. Jira's text search matches
 * `~ currentUser()` against mentions; it is word search, so callers verify
 * each candidate by the mention's account id. The `mentioned` set is built
 * on it.
 */
export const mentionsMeJql = (richFieldIds: readonly string[] = []) =>
  `(${[
    'comment',
    'description',
    ...richFieldIds.map((id) => `cf[${id.replace('customfield_', '')}]`),
  ]
    .map((field) => `${field} ~ currentUser()`)
    .join(' OR ')})`;

/**
 * JQL: everything in one project, every type, as Jira lists it: open, or
 * changed within the keep window; most recently updated first. Only a key's
 * own characters reach the query.
 */
export const projectIssuesJql = (projectKey: string, keepDays: number) =>
  `project = "${projectKey.replace(/[^A-Za-z0-9_]/g, '')}" AND ${keptJql(keepDays)} ORDER BY updated DESC`;

/**
 * JQL: every done issue in one project, epics and subtasks aside (its
 * page's figures and burn-up count neither), most recently resolved first.
 * Only a key's own characters reach the query.
 */
export const projectDoneJql = (projectKey: string) =>
  `project = "${projectKey.replace(/[^A-Za-z0-9_]/g, '')}" AND statusCategory = Done AND type != Epic AND type not in subTaskIssueTypes() ORDER BY resolved DESC`;

/**
 * JQL: what changed since `since` (epoch ms) that My work, Triage or Epics
 * may hold or have held: the projects' (`projects` quoted), the user's, and
 * what was taken off them lately, wherever it is.
 */
export const changedIssuesJql = (projects: readonly string[], since: number) =>
  `(${[
    ...(projects.length > 0 ? [`project in (${projects.join(', ')})`] : []),
    'assignee = currentUser()',
    'assignee CHANGED FROM currentUser() AFTER -1d',
  ].join(' OR ')}) AND updated >= ${Math.floor(since)} ORDER BY updated DESC`;

/** JQL: My work, most recently updated first. */
export const myWorkJql = (keepDays: number) =>
  `assignee = currentUser() AND ${keptJql(keepDays)} ORDER BY updated DESC`;
