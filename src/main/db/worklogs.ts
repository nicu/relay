import type { Worklog } from '../../shared/data/models';
import { transaction, type Database } from './database';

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

function toWorklog(row: WorklogRow): Worklog {
  return {
    id: row.id,
    issueKey: row.issue_key,
    issueSummary: row.issue_summary,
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
  /** A week's rows as sync stored them (for incremental merges). */
  weekRows(week: string): WorklogRow[];
  /** Makes these rows the week's whole content. */
  replaceWeek(week: string, rows: WorklogRow[]): void;
  clear(): void;
}

export function createWorklogRepository(db: Database): WorklogRepository {
  const select = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM worklogs WHERE week = ? ORDER BY started_at`,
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

  return {
    week(week) {
      return (select.all(week) as unknown as WorklogRow[]).map(toWorklog);
    },
    weekRows(week) {
      return select.all(week) as unknown as WorklogRow[];
    },
    replaceWeek(week, rows) {
      transaction(db, () => {
        removeWeek.run(week);
        for (const row of rows) upsert.run({ ...row });
      });
    },
    clear() {
      db.exec('DELETE FROM worklogs');
    },
  };
}
