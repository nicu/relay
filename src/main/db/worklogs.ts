import type { Worklog } from '../../shared/data/models';
import { rowsOf, transaction, type Database } from './database';

/** One `worklogs` row as sync writes it. */
export interface WorklogRow {
  id: string;
  week: string;
  issue_key: string;
  issue_summary: string;
  epic_key: string | null;
  epic_summary: string | null;
  started_at: number;
  seconds: number;
  comment: string | null;
  raw: string;
}

const COLUMNS = [
  'id',
  'week',
  'issue_key',
  'issue_summary',
  'epic_key',
  'epic_summary',
  'started_at',
  'seconds',
  'comment',
  'raw',
] as const satisfies readonly (keyof WorklogRow)[];

function toWorklog(row: WorklogRow & { issue_type: string | null }): Worklog {
  return {
    id: row.id,
    issueKey: row.issue_key,
    issueSummary: row.issue_summary,
    issueType: row.issue_type ?? undefined,
    epic: row.epic_key
      ? { key: row.epic_key, summary: row.epic_summary ?? '' }
      : undefined,
    startedAt: row.started_at,
    seconds: row.seconds,
    comment: row.comment ?? undefined,
  };
}

export interface WorklogRepository {
  /** A week's worklogs by start time. */
  week(week: string): Worklog[];
  /**
   * The worklogs filed from week `fromWeek` to before `beforeDay` (ISO
   * dates) that started in [`start`, `end`) (epoch ms): by week, then start
   * time.
   */
  between(
    fromWeek: string,
    beforeDay: string,
    start: number,
    end: number,
  ): Worklog[];
  /** A week's rows as sync stored them (for incremental merges). */
  weekRows(week: string): WorklogRow[];
  /**
   * Makes these rows the week's whole content. `readSince`: when Jira's read
   * began; a worklog the app wrote or removed after it (a push landing
   * meanwhile, its op gone) keeps what the app holds over the older read.
   */
  replaceWeek(week: string, rows: WorklogRow[], readSince?: number): void;
  clear(): void;
  /** One stored worklog as a row, whatever its week. */
  row(id: string): WorklogRow | null;
  /** Adds or replaces one worklog (the outbox's local writes). */
  put(row: WorklogRow): void;
  remove(id: string): void;
  /**
   * Called inside the transaction of every write from Jira (the week
   * replaced), so the outbox can put its pending changes back over it.
   */
  onSynced(listener: (week: string) => void): void;
}

/** How long the app's own writes outrank a read of Jira begun before them. */
const WRITE_MEMORY = 60 * 60_000;

export function createWorklogRepository(db: Database): WorklogRepository {
  const select = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM worklogs WHERE week = ? ORDER BY started_at`,
  );
  // The issue's type comes from the stored issue, when there is one.
  const selectWeek = db.prepare(
    `SELECT ${COLUMNS.map((column) => `w.${column}`).join(', ')}, i.issue_type
     FROM worklogs w LEFT JOIN issues i ON i.key = w.issue_key
     WHERE w.week = ? ORDER BY w.started_at`,
  );
  const selectBetween = db.prepare(
    `SELECT ${COLUMNS.map((column) => `w.${column}`).join(', ')}, i.issue_type
     FROM worklogs w LEFT JOIN issues i ON i.key = w.issue_key
     WHERE w.week >= ? AND w.week < ? AND w.started_at >= ? AND w.started_at < ?
     ORDER BY w.week, w.started_at`,
  );
  const removeWeek = db.prepare('DELETE FROM worklogs WHERE week = ?');
  // A worklog moved to another week is re-filed under the newer sync.
  const upsert = db.prepare(
    `INSERT INTO worklogs (${COLUMNS.join(', ')})
     VALUES (${COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${COLUMNS.filter((c) => c !== 'id')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );

  const selectOne = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM worklogs WHERE id = ?`,
  );
  const removeOne = db.prepare('DELETE FROM worklogs WHERE id = ?');
  const listeners: ((week: string) => void)[] = [];
  /** When the app last wrote or removed each worklog, this run (`replaceWeek`). */
  const written = new Map<string, number>();
  const wrote = (id: string) => {
    const now = Date.now();
    written.set(id, now);
    // A read outlives no hour: older marks can't matter.
    for (const [one, at] of written)
      if (at < now - WRITE_MEMORY) written.delete(one);
  };

  return {
    week(week) {
      return rowsOf<
        WorklogRow & {
          issue_type: string | null;
        }
      >(selectWeek.all(week)).map(toWorklog);
    },
    between(fromWeek, beforeDay, start, end) {
      return rowsOf<WorklogRow & { issue_type: string | null }>(
        selectBetween.all(fromWeek, beforeDay, start, end),
      ).map(toWorklog);
    },
    weekRows(week) {
      return rowsOf<WorklogRow>(select.all(week));
    },
    replaceWeek(week, rows, readSince) {
      const newer = new Set(
        readSince === undefined
          ? []
          : [...written].flatMap(([id, at]) => (at >= readSince ? [id] : [])),
      );
      transaction(db, () => {
        const kept = rowsOf<WorklogRow>(select.all(week)).filter((row) =>
          newer.has(row.id),
        );
        removeWeek.run(week);
        for (const row of rows) if (!newer.has(row.id)) upsert.run({ ...row });
        for (const row of kept) upsert.run({ ...row });
        for (const listener of listeners) listener(week);
      });
    },
    clear() {
      db.exec('DELETE FROM worklogs');
    },
    row(id) {
      return (selectOne.get(id) as WorklogRow | undefined) ?? null;
    },
    put(row) {
      upsert.run({ ...row });
      wrote(row.id);
    },
    remove(id) {
      removeOne.run(id);
      wrote(id);
    },
    onSynced(listener) {
      listeners.push(listener);
    },
  };
}
