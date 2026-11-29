import type { ClearDataTarget } from '../../shared/settings';
import { rowsOf, type Database } from './database';

/**
 * Bytes each table takes on disk, its indexes included (SQLite's `dbstat`),
 * in relay.db and its attached cache.
 */
function tableBytes(db: Database): Map<string, number> {
  const bytes = new Map<string, number>();
  try {
    const schemas = rowsOf<{ name: string }>(
      db.prepare('PRAGMA database_list').all(),
    ).map((row) => row.name);
    for (const schema of schemas.filter((name) => name !== 'temp')) {
      const rows = rowsOf<{ name: string; bytes: number }>(
        db
          .prepare(
            `SELECT s.tbl_name AS name, sum(d.pgsize) AS bytes
             FROM dbstat(?) d JOIN "${schema}".sqlite_schema s ON s.name = d.name
            GROUP BY s.tbl_name`,
          )
          .all(schema),
      );
      for (const row of rows) bytes.set(row.name, row.bytes);
    }
    return bytes;
  } catch {
    // A build without dbstat: sizes read as 0 rather than failing Settings.
    return new Map();
  }
}

/**
 * Roughly how much each Clear data choice frees: the tables it empties, the
 * attachment folder for images, the Searched issues' payloads.
 */
export function clearDataSizes(
  db: Database,
  attachmentBytes: number,
): Record<ClearDataTarget, number> {
  const tables = tableBytes(db);
  const sum = (...names: string[]) =>
    names.reduce((total, name) => total + (tables.get(name) ?? 0), 0);
  const searchIndex = [...tables.keys()].filter((name) =>
    name.startsWith('issue_search'),
  );
  const searched =
    (
      db
        .prepare(
          `SELECT sum(length(raw)) AS bytes FROM issues WHERE key IN
             (SELECT issue_key FROM issue_lists WHERE list = 'searched')`,
        )
        .get() as { bytes: number | null }
    ).bytes ?? 0;
  return {
    issues: sum(
      'issues',
      'issue_lists',
      'issue_status_history',
      'project_statuses',
      ...searchIndex,
    ),
    details: sum(
      'issue_details',
      'issue_comments',
      'issue_attachments',
      'issue_remote_links',
      'issue_development',
    ),
    attachments: attachmentBytes,
    worklogs: sum('worklogs'),
    activity: sum('inbox_events', 'event_levels'),
    kept: sum('activity_events', 'git_commits'),
    drafts: sum('worklog_drafts'),
    searched,
    seen: sum('issue_seen'),
    needsMe: sum('inbox_state', 'rule_matches'),
    history: sum('rule_runs', 'rule_asks', 'notifications'),
    rules: sum('rules'),
    tabs:
      (
        db
          .prepare(
            `SELECT length(value) AS bytes FROM settings WHERE key = 'tabs'`,
          )
          .get() as { bytes: number | null } | undefined
      )?.bytes ?? 0,
    conversations: sum('conversations', 'conversation_messages'),
    triage: sum('triage_dismissed'),
  };
}
