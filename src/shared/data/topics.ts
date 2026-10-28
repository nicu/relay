// The topic vocabulary: what a read depends on and what a write or sync
// touches. Built by functions so keys never drift between main and renderers.

import type { IssueListView } from './queries';

export type Topic =
  | `issue:${string}`
  | `list:${IssueListView}`
  | `worklogs:${string}`
  | 'inbox'
  | 'search'
  | 'rules'
  | 'statuses'
  | 'notifications'
  | 'settings'
  | 'recipes'
  | 'conversations'
  | 'activity'
  | 'drafts'
  | 'mail';

export const topics = {
  issue: (key: string): Topic => `issue:${key}`,
  list: (view: IssueListView): Topic => `list:${view}`,
  /** The user's worklogs in the week starting on `week` (a Monday, YYYY-MM-DD). */
  worklogs: (week: string): Topic => `worklogs:${week}`,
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
  /** The Assistant's recipes (local only). */
  recipes: (): Topic => 'recipes',
  /** The Assistant's conversations and their messages (local only). */
  conversations: (): Topic => 'conversations',
  /**
   * The Activity page's signals: own events, worklogs and commits. Its sync
   * scans the linked repositories and reads the user's own Jira activity.
   */
  activity: (): Topic => 'activity',
  /** Timesheet drafts made from the activity signals (local only). */
  drafts: (): Topic => 'drafts',
  /** Mail's threads and messages, and what intake picks (docs/plans/email.md). */
  mail: (): Topic => 'mail',
};
