import { rowsOf, type Database } from './database';

/** One `issue_local_links` row: a link the user added to an issue in the app. */
export interface LocalLinkRow {
  id: string;
  issue_key: string;
  url: string;
  title: string;
  created_at: number;
}

const COLUMNS = [
  'id',
  'issue_key',
  'url',
  'title',
  'created_at',
] as const satisfies readonly (keyof LocalLinkRow)[];

/**
 * Links the user added to issues: local only, never sent to Jira, kept when
 * Jira copies are cleared (they go with the account's folder).
 */
export interface IssueLinkRepository {
  /** An issue's links, oldest first. */
  list(key: string): LocalLinkRow[];
  /** One link by id, or null. */
  get(id: string): LocalLinkRow | null;
  /** Adds a link, or puts one back as it was (undo, redo). */
  put(row: LocalLinkRow): void;
  remove(id: string): void;
}

export function createIssueLinkRepository(db: Database): IssueLinkRepository {
  const selectList = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM issue_local_links
      WHERE issue_key = ? ORDER BY created_at, id`,
  );
  const selectOne = db.prepare(
    `SELECT ${COLUMNS.join(', ')} FROM issue_local_links WHERE id = ?`,
  );
  const upsert = db.prepare(
    `INSERT INTO issue_local_links (${COLUMNS.join(', ')})
     VALUES (${COLUMNS.map((column) => `:${column}`).join(', ')})
     ON CONFLICT (id) DO UPDATE SET ${COLUMNS.filter((c) => c !== 'id')
       .map((column) => `${column} = excluded.${column}`)
       .join(', ')}`,
  );
  const deleteOne = db.prepare('DELETE FROM issue_local_links WHERE id = ?');

  return {
    list(key) {
      return rowsOf<LocalLinkRow>(selectList.all(key));
    },
    get(id) {
      return (selectOne.get(id) as LocalLinkRow | undefined) ?? null;
    },
    put(row) {
      upsert.run({ ...row });
    },
    remove(id) {
      deleteOne.run(id);
    },
  };
}
