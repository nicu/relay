import type { Issue, StatusCategory } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { transaction, type Database } from './database';

/** One `issues` row as sync writes it; `seen_at` is local and left alone. */
export interface IssueRow {
  key: string;
  id: string;
  project_key: string;
  summary: string;
  status_id: string;
  status_name: string;
  status_category: StatusCategory;
  issue_type: string;
  parent_key: string | null;
  parent_summary: string | null;
  epic_key: string | null;
  epic_summary: string | null;
  assignee_id: string | null;
  created_at: number;
  updated_at: number;
  raw: string;
}

const COLUMNS = [
  'key',
  'id',
  'project_key',
  'summary',
  'status_id',
  'status_name',
  'status_category',
  'issue_type',
  'parent_key',
  'parent_summary',
  'epic_key',
  'epic_summary',
  'assignee_id',
  'created_at',
  'updated_at',
  'raw',
] as const satisfies readonly (keyof IssueRow)[];

function toIssue(row: IssueRow): Issue {
  return {
    key: row.key,
    id: row.id,
    projectKey: row.project_key,
    summary: row.summary,
    status: {
      id: row.status_id,
      name: row.status_name,
      category: row.status_category,
    },
    type: row.issue_type,
    parent: row.parent_key
      ? { key: row.parent_key, summary: row.parent_summary ?? '' }
      : undefined,
    epic: row.epic_key
      ? { key: row.epic_key, summary: row.epic_summary ?? '' }
      : undefined,
    assigneeId: row.assignee_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface IssueRepository {
  /** Issues in a list, in list order. */
  list(view: IssueListView): Issue[];
  /** Upserts the issues and makes them the list's whole content, in order. */
  replaceList(view: IssueListView, rows: IssueRow[]): void;
  /** Upserts the issues and adds them to a list, keeping what it had. */
  addToList(view: IssueListView, rows: IssueRow[]): void;
  /**
   * Upserts the issues and puts them first in a list, ahead of what it had,
   * keeping at most `cap` (the oldest fall off the end).
   */
  prependToList(view: IssueListView, rows: IssueRow[], cap: number): void;
  /** Issues whose key or summary contains `text`, best matches first. */
  search(text: string, limit: number): Issue[];
  /** Issues by key, from any list. */
  byKeys(keys: string[]): Map<string, Issue>;
  /** A list's issues with their raw Jira payload (for fields not modelled). */
  listWithRaw(view: IssueListView): { issue: Issue; raw: unknown }[];
  /**
   * One issue with its raw Jira payload and when the user last opened it in
   * the app (`seen_at`, local only).
   */
  withRaw(
    key: string,
  ): { issue: Issue; raw: unknown; seenAt: number | null } | null;
  /** Records that the user opened the issue at `at` (local only). */
  markSeen(key: string, at: number): void;
  /** Forgets every issue (on disconnect). */
  clear(): void;
}

export function createIssueRepository(db: Database): IssueRepository {
  const selectList = db.prepare(
    `SELECT ${COLUMNS.map((column) => `i.${column}`).join(', ')}
       FROM issue_lists l JOIN issues i ON i.key = l.issue_key
      WHERE l.list = ? ORDER BY l.position`,
  );
  const upsert = db.prepare(
    `INSERT INTO issues (${COLUMNS.join(', ')})
     VALUES (${COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (key) DO UPDATE SET ${COLUMNS.filter((c) => c !== 'key')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  const clearList = db.prepare('DELETE FROM issue_lists WHERE list = ?');
  const joinList = db.prepare(
    'INSERT OR IGNORE INTO issue_lists (list, issue_key, position) VALUES (?, ?, 0)',
  );
  // LIKE is case-insensitive for ASCII; `\` escapes the wildcards.
  const selectSearch = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM issues
      WHERE key LIKE :contains ESCAPE '\\' OR summary LIKE :contains ESCAPE '\\'
      ORDER BY CASE
          WHEN key LIKE :prefix ESCAPE '\\' THEN 0
          WHEN summary LIKE :prefix ESCAPE '\\' THEN 1
          WHEN key LIKE :contains ESCAPE '\\' THEN 2
          ELSE 3
        END, updated_at DESC
      LIMIT :limit`,
  );
  const selectByKey = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM issues WHERE key = ?`,
  );
  const selectWithSeen = db.prepare(
    `SELECT ${COLUMNS.join(', ')}, seen_at FROM issues WHERE key = ?`,
  );
  const updateSeen = db.prepare('UPDATE issues SET seen_at = ? WHERE key = ?');
  const addToList = db.prepare(
    'INSERT INTO issue_lists (list, issue_key, position) VALUES (?, ?, ?)',
  );
  const selectListKeys = db.prepare(
    'SELECT issue_key FROM issue_lists WHERE list = ? ORDER BY position',
  );
  // Issues no list references any more are dropped with their rows, and
  // their stored description and comments with them.
  const pruneIssues = db.prepare(
    'DELETE FROM issues WHERE key NOT IN (SELECT issue_key FROM issue_lists)',
  );
  const pruneDetails = db.prepare(
    'DELETE FROM issue_details WHERE key NOT IN (SELECT key FROM issues)',
  );
  const pruneComments = db.prepare(
    'DELETE FROM issue_comments WHERE issue_key NOT IN (SELECT key FROM issues)',
  );
  const pruneOrphans = {
    run() {
      pruneIssues.run();
      pruneDetails.run();
      pruneComments.run();
    },
  };

  return {
    list(view) {
      return (selectList.all(view) as unknown as IssueRow[]).map(toIssue);
    },
    replaceList(view, rows) {
      transaction(db, () => {
        for (const row of rows) upsert.run({ ...row });
        clearList.run(view);
        rows.forEach((row, position) => addToList.run(view, row.key, position));
        pruneOrphans.run();
      });
    },
    addToList(view, rows) {
      transaction(db, () => {
        for (const row of rows) {
          upsert.run({ ...row });
          joinList.run(view, row.key);
        }
      });
    },
    prependToList(view, rows, cap) {
      transaction(db, () => {
        const keys = [...new Set(rows.map((row) => row.key))];
        const kept = (selectListKeys.all(view) as { issue_key: string }[])
          .map((row) => row.issue_key)
          .filter((key) => !keys.includes(key));
        for (const row of rows) upsert.run({ ...row });
        clearList.run(view);
        [...keys, ...kept]
          .slice(0, cap)
          .forEach((key, position) => addToList.run(view, key, position));
        pruneOrphans.run();
      });
    },
    search(text, limit) {
      const like = text.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
      if (!like) return [];
      return (
        selectSearch.all({
          contains: `%${like}%`,
          prefix: `${like}%`,
          limit,
        }) as unknown as IssueRow[]
      ).map(toIssue);
    },
    byKeys(keys) {
      const found = new Map<string, Issue>();
      for (const key of new Set(keys)) {
        const row = selectByKey.get(key) as IssueRow | undefined;
        if (row) found.set(key, toIssue(row));
      }
      return found;
    },
    listWithRaw(view) {
      return (selectList.all(view) as unknown as IssueRow[]).map((row) => ({
        issue: toIssue(row),
        raw: JSON.parse(row.raw) as unknown,
      }));
    },
    withRaw(key) {
      const row = selectWithSeen.get(key) as
        | (IssueRow & { seen_at: number | null })
        | undefined;
      if (!row) return null;
      return {
        issue: toIssue(row),
        raw: JSON.parse(row.raw) as unknown,
        seenAt: row.seen_at ?? null,
      };
    },
    markSeen(key, at) {
      updateSeen.run(at, key);
    },
    clear() {
      transaction(db, () => {
        db.exec('DELETE FROM issue_lists');
        db.exec('DELETE FROM issues');
        pruneDetails.run();
        pruneComments.run();
      });
    },
  };
}
