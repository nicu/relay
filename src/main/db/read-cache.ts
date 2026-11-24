import { redactErrorText } from '../../shared/errors';
import type { Database } from './database';

/** One read of Jira as kept: what it answered, or why it failed. */
export interface KeptRead {
  at: number;
  failed: string | null;
  value: unknown;
}

export function createReadCacheRepository(db: Database) {
  const select = db.prepare(
    'SELECT at, failed, json FROM jira_reads WHERE id = ?',
  );
  const upsert = db.prepare(
    `INSERT INTO jira_reads (id, at, failed, json) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE
       SET at = excluded.at, failed = excluded.failed, json = excluded.json`,
  );
  const remove = db.prepare('DELETE FROM jira_reads WHERE id = ?');
  const removePrefix = db.prepare(
    'DELETE FROM jira_reads WHERE substr(id, 1, length(?1)) = ?1',
  );
  const removeFailed = db.prepare(
    'DELETE FROM jira_reads WHERE failed IS NOT NULL',
  );
  const removeOld = db.prepare(
    `DELETE FROM jira_reads
      WHERE at < ?1
         OR (at < ?2 AND (id GLOB 'text:*' OR id GLOB 'jira:*'
                          OR id GLOB 'jql:*' OR id GLOB 'key:*'))`,
  );
  // What was read of the issues stays true of them, signed out or not.
  const removeSetup = db.prepare(
    `DELETE FROM jira_reads
      WHERE NOT (id GLOB 'projects:*' OR id GLOB 'done:*')`,
  );

  return {
    get(id: string): KeptRead | null {
      const row = select.get(id) as
        | { at: number; failed: string | null; json: string | null }
        | undefined;
      if (!row) return null;
      return {
        at: row.at,
        failed: row.failed,
        value: row.json === null ? undefined : JSON.parse(row.json),
      };
    },
    set(id: string, { at, failed, value }: KeptRead) {
      upsert.run(
        id,
        at,
        redactErrorText(failed) ?? null,
        value === undefined ? null : JSON.stringify(value),
      );
    },
    forget(id: string) {
      remove.run(id);
    },
    forgetPrefix(prefix: string) {
      removePrefix.run(prefix);
    },
    forgetFailures() {
      removeFailed.run();
    },
    /** Drops what's past `before`, and searches (they hold rows) past `searches`. */
    prune(before: number, searches: number) {
      removeOld.run(before, searches);
    },
    clearSetup() {
      removeSetup.run();
    },
    clear() {
      db.exec('DELETE FROM jira_reads');
    },
  };
}
