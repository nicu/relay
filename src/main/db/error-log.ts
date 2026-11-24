import {
  ERRORS_PAGE,
  type ErrorDetails,
  type ErrorEntry,
  type ErrorResolution,
  type ErrorSource,
  type ErrorsQuery,
  type NewError,
} from '../../shared/errors';
import { rowsOf, transaction, type Database } from './database';
import { parseJson } from './json';
import { clampLimit } from '../../shared/data/params';

interface Row {
  id: number;
  at: number;
  last_at: number;
  count: number;
  source: string;
  issue_key: string | null;
  command: string | null;
  message: string;
  details: string;
  resolution: string | null;
  resolved_at: number | null;
  seen: number;
}

const COLUMNS =
  'id, at, last_at, count, source, issue_key, command, message, details, resolution, resolved_at, seen';

const parseDetails = (json: string): ErrorDetails => {
  const value = parseJson<unknown>(json, null);
  return value && typeof value === 'object' ? (value as ErrorDetails) : {};
};

const toEntry = (row: Row): ErrorEntry => ({
  id: row.id,
  at: row.at,
  lastAt: row.last_at,
  count: row.count,
  source: row.source as ErrorSource,
  key: row.issue_key,
  command: row.command,
  message: row.message,
  details: parseDetails(row.details),
  resolution: row.resolution as ErrorResolution | null,
  resolvedAt: row.resolved_at,
  seen: row.seen === 1,
});

/** An error's row as stored, `ref` and all: what an undone delete puts back. */
export interface StoredErrorRow extends Row {
  ref: string | null;
}

/** The `error_log` table. Takes errors already redacted (errors/log.ts does). */
export interface ErrorLogRepository {
  /**
   * Adds an error, or counts it once more when the newest unresolved one
   * with the same `ref` says the same: its id either way.
   */
  add(error: NewError, at: number): number;
  /** Sets the resolution of every unresolved error about `ref`; how many. */
  resolve(ref: string, resolution: ErrorResolution, at: number): number;
  /** Newest first (by when each last happened), a page at a time. */
  list(query: ErrorsQuery): { entries: ErrorEntry[]; more: boolean };
  get(id: number): ErrorEntry | null;
  count(): number;
  unseen(): number;
  markSeen(): number;
  /** An issue made in the app got its Jira key: its errors follow it. */
  renameKey(from: string, to: string): number;
  /** Drops what last happened before `before` (the keep window). */
  prune(before: number): number;
  /** Drops these errors; how many were kept. */
  remove(ids: readonly number[]): number;
  clear(): void;
  /** These errors' rows as stored (every one, without `ids`), to put back. */
  snapshot(ids?: readonly number[]): StoredErrorRow[];
  /** Puts rows back as they were (an undone delete); how many came back. */
  restore(rows: readonly StoredErrorRow[]): number;
}

export function createErrorLogRepository(db: Database): ErrorLogRepository {
  const latest = db.prepare(
    `SELECT id, message FROM error_log
     WHERE ref = ? AND resolution IS NULL ORDER BY id DESC LIMIT 1`,
  );
  const bump = db.prepare(
    `UPDATE error_log SET count = count + 1, last_at = ?, details = ?, seen = 0
     WHERE id = ?`,
  );
  const insert = db.prepare(
    `INSERT INTO error_log
       (at, last_at, source, issue_key, command, ref, message, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const resolveRef = db.prepare(
    `UPDATE error_log SET resolution = ?, resolved_at = ?
     WHERE ref = ? AND resolution IS NULL`,
  );
  const one = db.prepare(`SELECT ${COLUMNS} FROM error_log WHERE id = ?`);
  const total = db.prepare('SELECT COUNT(*) AS n FROM error_log');
  const unseen = db.prepare(
    'SELECT COUNT(*) AS n FROM error_log WHERE seen = 0',
  );
  const seen = db.prepare('UPDATE error_log SET seen = 1 WHERE seen = 0');
  const prune = db.prepare('DELETE FROM error_log WHERE last_at < ?');
  const clear = db.prepare('DELETE FROM error_log');
  const removeOne = db.prepare('DELETE FROM error_log WHERE id = ?');
  const stored = db.prepare(
    `SELECT ${COLUMNS}, ref FROM error_log WHERE id = ?`,
  );
  const storedAll = db.prepare(
    `SELECT ${COLUMNS}, ref FROM error_log ORDER BY id`,
  );
  const putBack = db.prepare(
    `INSERT OR IGNORE INTO error_log (${COLUMNS}, ref)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const rename = db.prepare(
    'UPDATE error_log SET issue_key = ? WHERE issue_key = ?',
  );

  return {
    add(error, at) {
      return transaction(db, () => {
        const details = JSON.stringify(error.details ?? {});
        const same = error.ref
          ? (latest.get(error.ref) as
              | { id: number; message: string }
              | undefined)
          : undefined;
        if (same && same.message === error.message) {
          bump.run(at, details, same.id);
          return same.id;
        }
        const result = insert.run(
          at,
          at,
          error.source,
          error.key ?? null,
          error.command ?? null,
          error.ref ?? null,
          error.message,
          details,
        );
        return Number(result.lastInsertRowid);
      });
    },
    resolve(ref, resolution, at) {
      return Number(resolveRef.run(resolution, at, ref).changes);
    },
    list({ id, source, since, key, before, limit }) {
      const where: string[] = [];
      const values: (string | number)[] = [];
      if (id !== undefined) {
        where.push('id = ?');
        values.push(id);
      }
      if (source) {
        where.push('source = ?');
        values.push(source);
      }
      if (since !== undefined) {
        where.push('last_at >= ?');
        values.push(since);
      }
      if (key) {
        where.push('issue_key = ?');
        values.push(key);
      }
      // After the page's last entry, by when it last happened.
      const after =
        before === undefined ? undefined : (one.get(before) as Row | undefined);
      if (after) {
        where.push('(last_at < ? OR (last_at = ? AND id < ?))');
        values.push(after.last_at, after.last_at, after.id);
      } else if (before !== undefined) {
        where.push('id < ?');
        values.push(before);
      }
      const size = clampLimit(limit, ERRORS_PAGE, ERRORS_PAGE);
      const rows = rowsOf<Row>(
        db
          .prepare(
            `SELECT ${COLUMNS} FROM error_log
             ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
             ORDER BY last_at DESC, id DESC LIMIT ?`,
          )
          .all(...values, size + 1),
      );
      return {
        entries: rows.slice(0, size).map(toEntry),
        more: rows.length > size,
      };
    },
    get(id) {
      const row = one.get(id) as Row | undefined;
      return row ? toEntry(row) : null;
    },
    count: () => (total.get() as { n: number }).n,
    unseen: () => (unseen.get() as { n: number }).n,
    markSeen: () => Number(seen.run().changes),
    renameKey: (from, to) => Number(rename.run(to, from).changes),
    prune: (before) => Number(prune.run(before).changes),
    remove: (ids) =>
      transaction(db, () =>
        ids.reduce((n, id) => n + Number(removeOne.run(id).changes), 0),
      ),
    clear: () => void clear.run(),
    snapshot: (ids) =>
      ids === undefined
        ? rowsOf<StoredErrorRow>(storedAll.all())
        : ids.flatMap((id) => {
            const row = stored.get(id) as StoredErrorRow | undefined;
            return row ? [row] : [];
          }),
    restore: (rows) =>
      transaction(db, () =>
        rows.reduce(
          (n, row) =>
            n +
            Number(
              putBack.run(
                row.id,
                row.at,
                row.last_at,
                row.count,
                row.source,
                row.issue_key,
                row.command,
                row.message,
                row.details,
                row.resolution,
                row.resolved_at,
                row.seen,
                row.ref,
              ).changes,
            ),
          0,
        ),
      ),
  };
}
