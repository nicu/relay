// What a query reads (docs/plans/foundations.md › Phase 4): the account
// database's tables, named here so a query's definition can say which it
// reads (`reads`) and main can tell a window which were written. The list
// is the schema's (`query-reads.test.ts` holds it to what the migrations
// make), views and the full-text index's own tables aside.

export const TABLES = [
  'activity_events',
  'change_sets',
  'conversation_messages',
  'conversations',
  'decisions',
  'draft_runs',
  'error_log',
  'event_levels',
  'git_commits',
  'inbox_events',
  'inbox_state',
  'issue_attachments',
  'issue_comments',
  'issue_details',
  'issue_development',
  'issue_lists',
  'issue_local_links',
  'issue_mentions',
  'issue_mentions_dirty',
  'issue_people',
  'issue_remote_links',
  'issue_search',
  'issue_search_dirty',
  'issue_seen',
  'issue_status_history',
  'issue_transitions',
  'issue_worked_on',
  'issue_worked_on_check',
  'issue_worklogs',
  'issues',
  'jira_reads',
  'mcp_clients',
  'mcp_requests',
  'notifications',
  'outbox',
  'outbox_ids',
  'project_statuses',
  'release_notes',
  'rule_asks',
  'rule_matches',
  'rule_runs',
  'rules',
  'settings',
  'skill_defaults_removed',
  'skills',
  'sync_state',
  'timer_entries',
  'timer_events',
  'triage_dismissed',
  'worklog_drafts',
  'worklogs',
] as const;

export type Table = (typeof TABLES)[number];

/**
 * What a query reads that isn't a table, each changed by the one owner that
 * says so: the browser's captures (held in memory), the app's files on
 * disk (the database's and the attachment cache's sizes) and the calendar
 * feed's days off (`calendar.feed`, held in memory). App-wide settings are
 * app.db's `settings` table, recorded as the account's is.
 */
export const OUTSIDE_SOURCES = ['captures', 'files', 'calendar'] as const;

export type OutsideSource = (typeof OUTSIDE_SOURCES)[number];

/** What a query can read: a table, or a source outside the database. */
export type Source = Table | OutsideSource;

const SOURCES = new Set<string>([...TABLES, ...OUTSIDE_SOURCES]);

export const isSource = (value: unknown): value is Source =>
  typeof value === 'string' && SOURCES.has(value);
