// The topic vocabulary: what a read depends on and what a write or sync
// touches. Built by functions so keys never drift between main and renderers.

/**
 * The app's issue lists (shared/involvement.ts names the sets): My work
 * (`assigned`), everything you're involved in (`involved`, which holds My
 * work), the latest `issues.jqlSearch` results, and issues looked up in Jira
 * from ⌘K (`issues.lookup`), kept a while.
 */
export type IssueListView =
  | 'assigned'
  | 'involved'
  /**
   * Issues outside the involved set where someone @mentioned the user
   * within the keep window (shared/involvement.ts), synced with the inbox.
   */
  | 'mentioned'
  | 'jql'
  | 'searched'
  /** Draft issues (shared/new-issue.ts): made here, held until published. */
  | 'drafts'
  /** Open tabs and recent issues (shared/tabs.ts): kept stored while listed. */
  | 'tabs'
  /**
   * Issues of Inbox's items: kept stored while listed, whatever the
   * involved set and the keep window let go, since Inbox never expires.
   */
  | 'needs-me'
  /** Issues with changes not in Jira yet: kept stored until they're pushed. */
  | 'outbox'
  /**
   * Open issues in the site's projects that nobody is assigned and no epic
   * holds (the Triage page, docs/plans/projects.md).
   */
  | 'triage'
  /** The open epics of the site's projects (the sidebar's, docs/plans/projects.md). */
  | 'epics'
  /**
   * Every issue in one epic (`epic:ONE-12`), whoever it's assigned to:
   * fetched when the epic's page reads it, kept while the epic is an open
   * or recent tab.
   */
  | `epic:${string}`
  /**
   * Everything in one project (`project:PAY`), every type, whoever it's
   * assigned to, open or changed within the keep window: its page. Fetched
   * when the page reads it; kept while the sidebar lists the project or its page is shown.
   */
  | `project:${string}`
  /**
   * Every done issue in one project (`project-done:PAY`), epics and subtasks
   * aside, for its page's figures and burn-up: what `project:PAY` lets go
   * past the keep window. Fetched with it, kept and dropped with it.
   */
  | `project-done:${string}`
  /**
   * Every issue in one release across the site's projects (`release:#4.2`,
   * by `releaseKey`), whoever has it, done ones too: its page
   * (docs/plans/releases.md). Fetched when read, kept while a tab shows it
   * or it's one of the projects' upcoming versions.
   */
  | `release:${string}`
  /**
   * The Releases page (docs/plans/releases-page.md): the issues of each
   * project's shipped, current and next release (`releaseLanes`), read
   * from those releases' own lists, never stored on its own.
   */
  | 'releases';

export type Topic =
  | `issue:${string}`
  | `list:${IssueListView}`
  | `worklogs:${string}`
  | `status-history:${IssueListView}`
  | 'inbox'
  | 'search'
  | 'rules'
  | 'statuses'
  | 'notifications'
  | 'settings'
  | 'skills'
  | 'conversations'
  | 'activity'
  | 'drafts'
  | 'standup'
  | 'errors'
  | 'captures'
  | 'changes'
  | 'decisions'
  | 'timers'
  | 'playbooks'
  | 'requests'
  | 'handover'
  | 'triage'
  | 'releases';

/** The list of an epic's issues. */
export const epicList = (key: string): IssueListView => `epic:${key}`;

/** The list of a project's issues (its page). */
export const projectList = (key: string): IssueListView => `project:${key}`;

/**
 * One release's issues across projects (its page), by `releaseKey`: `4.2`
 * and `v4.2.0` are both `release:#4.2`.
 */
export const releaseList = (key: string): IssueListView => `release:${key}`;

/** The Releases page's list: its releases' lists together (`releaseLanes`). */
export const RELEASES_LIST: IssueListView = 'releases';

/** A project's done issues, older ones too (its page's figures and burn-up). */
export const projectDoneList = (key: string): IssueListView =>
  `project-done:${key}`;

/**
 * What rules look at: the involved set, issues the user was @mentioned on,
 * and Inbox's own issues.
 */
export const RULE_SCOPE: IssueListView[] = [
  'involved',
  'mentioned',
  'needs-me',
];

export const topics = {
  issue: (key: string): Topic => `issue:${key}`,
  list: (view: IssueListView): Topic => `list:${view}`,
  /** The user's worklogs in the week starting on `week` (a Monday, YYYY-MM-DD). */
  worklogs: (week: string): Topic => `worklogs:${week}`,
  /**
   * The status changes of a list's issues (`status-history:epic:ONE-12`),
   * from Jira's changelogs: read only by the burn-up's status line.
   */
  statusHistory: (list: IssueListView): Topic => `status-history:${list}`,
  /** The inbox: events on involved issues and checks. */
  inbox: (): Topic => 'inbox',
  /** Searches over every local issue; changes with any issue list. */
  search: (): Topic => 'search',
  /** Rules, their match counts and run log. */
  rules: (): Topic => 'rules',
  /** Statuses per project, for the rule editor's picker. */
  statuses: (): Topic => 'statuses',
  /** Notifications shown, kept for MCP's `get_notifications`. */
  notifications: (): Topic => 'notifications',
  /** Live values the Settings modal shows (sizes, last sync, fields). */
  settings: (): Topic => 'settings',
  /** The Assistant's skills (local only). */
  skills: (): Topic => 'skills',
  /** The Assistant's conversations and their messages (local only). */
  conversations: (): Topic => 'conversations',
  /**
   * The Activity page's signals: own events, worklogs and commits. Its sync
   * scans the linked repositories and reads the user's own Jira activity.
   */
  activity: (): Topic => 'activity',
  /** Timesheet drafts made from the activity signals (local only). */
  drafts: (): Topic => 'drafts',
  /**
   * Standup notes (docs/plans/standup.md): read from the activity signals,
   * the user's issues and the working days, so any of them changes it.
   */
  standup: (): Topic => 'standup',
  /** The error log (local only): written by `context.errors`. */
  errors: (): Topic => 'errors',
  /** The browser bridge's captures (local files): saved, deleted, restored. */
  captures: (): Topic => 'captures',
  /**
   * Change sets waiting for review (docs/plans/change-sets.md): their
   * dialog and the title bar's `N to review` (local only).
   */
  changes: (): Topic => 'changes',
  /**
   * Epics' decision records (docs/plans/decision-record.md): local only,
   * written by main.
   */
  decisions: (): Topic => 'decisions',
  /** Timers (docs/plans/playbooks.md › Timers): local only, written by main. */
  timers: (): Topic => 'timers',
  /** The account's playbooks (docs/plans/playbooks.md › Playbooks): local only. */
  playbooks: (): Topic => 'playbooks',
  /**
   * MCP clients' writes waiting for approval (docs/mcp-server.md › Modes and
   * approval): the review dialog with the change sets, and the title bar's
   * `N to review` (local only).
   */
  requests: (): Topic => 'requests',
  /**
   * The handover before the user's own day off (shared/handover.ts): the
   * user's issues, their events and the working days.
   */
  handover: (): Topic => 'handover',
  /**
   * Triage's dismissed suggestions (docs/plans/triage-suggestions.md):
   * local only, written by main.
   */
  triage: (): Topic => 'triage',
  /** Release notes as edited here (local only): the release readiness page's. */
  releases: (): Topic => 'releases',
};

/** A topic that names one thing and carries nothing: `inbox`, `rules`. */
type NamedTopic = Exclude<
  Topic,
  `issue:${string}` | `list:${string}` | `worklogs:${string}`
>;

/** A topic read back into what it names. */
export type TopicParts =
  | { kind: 'issue'; key: string }
  /** An epic's list (`list:epic:ONE-12`): the epic's key. */
  | { kind: 'epic'; key: string }
  | { kind: 'list'; view: IssueListView }
  /** The Monday the week starts on, YYYY-MM-DD. */
  | { kind: 'worklogs'; week: string }
  | { kind: NamedTopic };

/**
 * Whether a value from outside (a window's refresh) has a topic's shape: a
 * lowercase name, then any parts after `:` on one line (`list:epic:ONE-12`).
 */
export const isTopic = (value: unknown): value is Topic =>
  typeof value === 'string' &&
  value.length <= 300 &&
  /^[a-z][a-z-]*(?::[^\r\n]+)?$/.test(value);

/** The inverse of `topics`: `issue:ONE-2` → `{ kind: 'issue', key: 'ONE-2' }`. */
export function parseTopic(topic: Topic): TopicParts {
  const at = topic.indexOf(':');
  if (at < 0) return { kind: topic as NamedTopic };
  const head = topic.slice(0, at);
  const tail = topic.slice(at + 1);
  if (head === 'issue') return { kind: 'issue', key: tail };
  if (head === 'worklogs') return { kind: 'worklogs', week: tail };
  if (tail.startsWith('epic:'))
    return { kind: 'epic', key: tail.slice('epic:'.length) };
  return { kind: 'list', view: tail as IssueListView };
}
