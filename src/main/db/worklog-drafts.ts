import type { DraftPlan } from '../../shared/timesheet';
import { transaction, type Database } from './database';

/** A stored draft: a generated plan with its id. */
export interface DraftRow extends DraftPlan {
  id: string;
}

interface StoredDraft {
  id: string;
  day: string;
  issue_key: string;
  started_at: number;
  seconds: number;
  carried: number;
  reason: string;
}

/** Timesheet drafts, by day (docs/plans/activity.md › Timesheet generation). */
export interface WorklogDraftRepository {
  /** Drafts from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  range(from: string, to: string): DraftRow[];
  /** Makes `rows` the drafts from `from` up to `to`. */
  replaceRange(from: string, to: string, rows: DraftRow[]): void;
  clear(): void;
}

export function createWorklogDraftRepository(
  db: Database,
): WorklogDraftRepository {
  const select = db.prepare(
    'SELECT * FROM worklog_drafts WHERE day >= ? AND day < ? ORDER BY started_at',
  );
  const remove = db.prepare(
    'DELETE FROM worklog_drafts WHERE day >= ? AND day < ?',
  );
  const insert = db.prepare(
    `INSERT OR REPLACE INTO worklog_drafts (id, day, issue_key, started_at, seconds, carried, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  return {
    range(from, to) {
      return (select.all(from, to) as unknown as StoredDraft[]).map((row) => ({
        id: row.id,
        day: row.day,
        issueKey: row.issue_key,
        startedAt: row.started_at,
        seconds: row.seconds,
        carried: row.carried === 1,
        reason: row.reason,
      }));
    },
    replaceRange(from, to, rows) {
      transaction(db, () => {
        remove.run(from, to);
        for (const row of rows)
          insert.run(
            row.id,
            row.day,
            row.issueKey,
            row.startedAt,
            row.seconds,
            row.carried ? 1 : 0,
            row.reason,
          );
      });
    },
    clear() {
      db.exec('DELETE FROM worklog_drafts');
    },
  };
}
