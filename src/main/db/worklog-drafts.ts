import type { DraftPlan } from '../../shared/timesheet';
import { rowsOf, transaction, type Database } from './database';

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
  evidence: string;
  pinned: number;
}

/**
 * What one generation used for its range: the signals it weighed and the
 * time logged per day (plus what accepting its drafts logged since).
 */
export interface DraftRun {
  from: string;
  to: string;
  madeAt: number;
  signals: string[];
  logged: Record<string, number>;
}

interface StoredRun {
  from_day: string;
  to_day: string;
  made_at: number;
  signals: string;
  logged: string;
}

/** Timesheet drafts, by day (docs/plans/activity.md › Timesheet generation). */
export interface WorklogDraftRepository {
  /** Drafts from `from` up to `to` (YYYY-MM-DD, `to` not included), by start. */
  range(from: string, to: string): DraftRow[];
  /** Makes `rows` the drafts from `from` up to `to`. */
  replaceRange(from: string, to: string, rows: DraftRow[]): void;
  /** These drafts, those still stored. */
  byIds(ids: readonly string[]): DraftRow[];
  remove(ids: readonly string[]): void;
  /** Puts drafts back as they were (an undo). */
  put(rows: readonly DraftRow[]): void;
  /** The generations whose range meets `from` up to `to`. */
  runs(from: string, to: string): DraftRun[];
  /** Records a generation; the runs its range meets give way. */
  putRun(run: DraftRun): void;
  /** Puts runs back as they were (an undo): those meeting the range go first. */
  replaceRuns(from: string, to: string, runs: readonly DraftRun[]): void;
  clear(): void;
}

const toRow = (row: StoredDraft): DraftRow => ({
  id: row.id,
  day: row.day,
  issueKey: row.issue_key,
  startedAt: row.started_at,
  seconds: row.seconds,
  carried: row.carried === 1,
  reason: row.reason,
  evidence: JSON.parse(row.evidence) as DraftRow['evidence'],
  ...(row.pinned === 1 ? { pinned: true } : {}),
});

export function createWorklogDraftRepository(
  db: Database,
): WorklogDraftRepository {
  const select = db.prepare(
    'SELECT * FROM worklog_drafts WHERE day >= ? AND day < ? ORDER BY started_at',
  );
  const remove = db.prepare(
    'DELETE FROM worklog_drafts WHERE day >= ? AND day < ?',
  );
  const selectOne = db.prepare('SELECT * FROM worklog_drafts WHERE id = ?');
  const selectRuns = db.prepare(
    'SELECT * FROM draft_runs WHERE from_day < ? AND to_day > ?',
  );
  const removeRuns = db.prepare(
    'DELETE FROM draft_runs WHERE from_day < ? AND to_day > ?',
  );
  const insertRun = db.prepare(
    `INSERT OR REPLACE INTO draft_runs (from_day, to_day, made_at, signals, logged)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const writeRun = (run: DraftRun) =>
    insertRun.run(
      run.from,
      run.to,
      run.madeAt,
      JSON.stringify(run.signals),
      JSON.stringify(run.logged),
    );
  const removeOne = db.prepare('DELETE FROM worklog_drafts WHERE id = ?');
  const insert = db.prepare(
    `INSERT OR REPLACE INTO worklog_drafts (id, day, issue_key, started_at, seconds, carried, reason, evidence, pinned)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const write = (row: DraftRow) =>
    insert.run(
      row.id,
      row.day,
      row.issueKey,
      row.startedAt,
      row.seconds,
      row.carried ? 1 : 0,
      row.reason,
      JSON.stringify(row.evidence),
      row.pinned ? 1 : 0,
    );
  return {
    range(from, to) {
      return rowsOf<StoredDraft>(select.all(from, to)).map(toRow);
    },
    replaceRange(from, to, rows) {
      transaction(db, () => {
        remove.run(from, to);
        for (const row of rows) write(row);
      });
    },
    byIds(ids) {
      return ids.flatMap((id) => {
        const row = selectOne.get(id) as StoredDraft | undefined;
        return row ? [toRow(row)] : [];
      });
    },
    remove(ids) {
      transaction(db, () => {
        for (const id of ids) removeOne.run(id);
      });
    },
    put(rows) {
      transaction(db, () => {
        for (const row of rows) write(row);
      });
    },
    runs(from, to) {
      return rowsOf<StoredRun>(selectRuns.all(to, from)).map((row) => ({
        from: row.from_day,
        to: row.to_day,
        madeAt: row.made_at,
        signals: JSON.parse(row.signals) as string[],
        logged: JSON.parse(row.logged) as Record<string, number>,
      }));
    },
    putRun(run) {
      transaction(db, () => {
        removeRuns.run(run.to, run.from);
        writeRun(run);
      });
    },
    replaceRuns(from, to, runs) {
      transaction(db, () => {
        removeRuns.run(to, from);
        for (const run of runs) writeRun(run);
      });
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM worklog_drafts');
        db.exec('DELETE FROM draft_runs');
      });
    },
  };
}
