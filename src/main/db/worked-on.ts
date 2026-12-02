// Issues the user worked on, kept locally for good (docs/plans/sync-budget.md):
// once marked, sync never removes one. By Jira's issue id, so a key that
// changes (a move) keeps it. What counts is My role › Contributor
// (`shared/involvement.ts`); Not mine on its Inbox item sets it aside until
// newer work.

import { rowsOf, transaction, type Database } from './database';

/**
 * How marks are worked out: raised when that changes, which forgets them
 * and asks Jira afresh.
 */
export const WORKED_ON_VERSION = 1;

export interface WorkedOnRepository {
  /** Marks these issues, keeping each one's latest work time. */
  mark(marks: readonly { id: string; at: number }[]): void;
  /**
   * The keys of stored issues that count: marked, and not Not mine (their
   * `issue:KEY` Inbox item) since the latest work.
   */
  keys(): Set<string>;
  /** When Jira was last asked; null: never, or marks of an older version. */
  checkedAt(): number | null;
  setCheckedAt(at: number): void;
}

export function createWorkedOnRepository(db: Database): WorkedOnRepository {
  const upsert = db.prepare(
    `INSERT INTO issue_worked_on (issue_id, worked_at) VALUES (?, ?)
     ON CONFLICT (issue_id) DO UPDATE SET worked_at = max(worked_at, excluded.worked_at)`,
  );
  const selectKeys = db.prepare(
    `SELECT i.key FROM issue_worked_on w
       JOIN issues i ON i.id = w.issue_id
       LEFT JOIN inbox_state s ON s.item_id = 'issue:' || i.key
      WHERE s.cleared_how IS NOT 'dismissed' OR s.cleared_at <= w.worked_at`,
  );
  const selectCheck = db.prepare(
    'SELECT checked_at, version FROM issue_worked_on_check WHERE id = 1',
  );
  const saveCheck = db.prepare(
    `INSERT INTO issue_worked_on_check (id, checked_at, version) VALUES (1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET checked_at = excluded.checked_at, version = excluded.version`,
  );
  const forgetMarks = db.prepare('DELETE FROM issue_worked_on');

  return {
    mark(marks) {
      if (marks.length === 0) return;
      transaction(db, () => {
        for (const { id, at } of marks) upsert.run(id, at);
      });
    },
    keys() {
      return new Set(
        rowsOf<{ key: string }>(selectKeys.all()).map((r) => r.key),
      );
    },
    checkedAt() {
      const row = selectCheck.get() as
        | { checked_at: number | null; version: number }
        | undefined;
      if (!row) return null;
      if (row.version === WORKED_ON_VERSION) return row.checked_at;
      // Worked out another way before: forget them, ask again.
      transaction(db, () => {
        forgetMarks.run();
        saveCheck.run(null, WORKED_ON_VERSION);
      });
      return null;
    },
    setCheckedAt(at) {
      saveCheck.run(at, WORKED_ON_VERSION);
    },
  };
}
