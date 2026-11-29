// An account made before the split, moved to two files (docs/plans/
// foundations.md › Phase 5, part three): its rows are copied into a new
// relay.db and cache.db built beside it, checked, and only then put in its
// place, the old file kept as `relay.before-split.db`. Nothing is read from
// Jira: Jira's copy moves with the rest, so it works offline and nothing
// shows missing meanwhile. Any failure leaves the old file as it was, to
// open as before and move on the next open.

import { existsSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

/** The old file, kept beside the new ones for a release. */
export const BEFORE_SPLIT_FILE = 'relay.before-split.db';

/** Where `file`'s old copy is kept once it has moved. */
export const beforeSplitOf = (file: string) =>
  path.join(path.dirname(file), BEFORE_SPLIT_FILE);

/** The new relay.db while it's being filled. */
const nextOf = (file: string) => `${file}.next`;

const SUFFIXES = ['', '-wal', '-shm'];

/** A database file and its WAL files, gone. */
export function removeDatabaseFile(file: string) {
  if (file === ':memory:') return;
  for (const suffix of SUFFIXES) rmSync(file + suffix, { force: true });
}

function moveDatabaseFile(from: string, to: string) {
  removeDatabaseFile(to);
  for (const suffix of SUFFIXES)
    if (existsSync(from + suffix)) renameSync(from + suffix, to + suffix);
}

/**
 * A move stopped between setting the old file aside and putting the new
 * one in its place: the new one, complete, goes there now.
 */
export function finishMove(file: string) {
  if (file === ':memory:' || existsSync(file)) return;
  if (existsSync(nextOf(file)) && existsSync(beforeSplitOf(file)))
    moveDatabaseFile(nextOf(file), file);
}

/**
 * The tables relay.db's or the cache's copy is filled by other means: the
 * migrations' record, issues' people (their triggers make them from each
 * issue copied), the search index (copied with its rowids) and what waits
 * to be indexed again (copied after, as the old file had it).
 */
const FILLED_OTHERWISE = new Set([
  'schema_migrations',
  'issue_people',
  'issue_search_dirty',
  'issue_mentions_dirty',
]);

/** A schema's tables, a full-text table's and its own aside. */
function plainTables(db: DatabaseSync, schema: string): string[] {
  const rows = db
    .prepare(
      `SELECT name, sql FROM ${schema}.sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`,
    )
    .all() as { name: string; sql: string }[];
  const virtual = rows
    .filter((row) => /^CREATE VIRTUAL/i.test(row.sql))
    .map((row) => row.name);
  return rows
    .map((row) => row.name)
    .filter(
      (name) =>
        !virtual.some((v) => name === v || name.startsWith(`${v}_`)) &&
        !FILLED_OTHERWISE.has(name),
    );
}

const columnsOf = (db: DatabaseSync, schema: string, table: string) =>
  (
    db.prepare(`PRAGMA ${schema}.table_info("${table}")`).all() as {
      name: string;
    }[]
  ).map((column) => column.name);

const countOf = (db: DatabaseSync, schema: string, table: string) =>
  (
    db.prepare(`SELECT count(*) AS n FROM ${schema}."${table}"`).get() as {
      n: number;
    }
  ).n;

export interface MoveReport {
  /** Rows copied, by table. */
  rows: Record<string, number>;
}

/**
 * Moves the one-file database at `file`, up to date with the steps before
 * the split and closed, to two files: `openNew` makes the empty pair (the
 * baseline, the cache attached as `cache`) at the path it's given. Throws,
 * the old file untouched and nothing new left, when a step fails or a
 * table's rows don't all arrive.
 */
export function moveToTwoFiles(
  file: string,
  cacheFile: string,
  openNew: (file: string) => DatabaseSync,
): MoveReport {
  const next = nextOf(file);
  // What an earlier try left.
  removeDatabaseFile(next);
  removeDatabaseFile(cacheFile);
  const db = openNew(next);
  let open = true;
  const rows: Record<string, number> = {};
  try {
    db.prepare('ATTACH DATABASE ? AS old').run(file);
    // Copied in any order: each table's rows arrive whole, then are checked.
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      for (const schema of ['main', 'cache']) {
        for (const table of plainTables(db, schema)) {
          const had = new Set(columnsOf(db, 'old', table));
          if (had.size === 0) continue;
          // Columns both have: one the split dropped (`issues.seen_at`) stays.
          const columns = columnsOf(db, schema, table)
            .filter((column) => had.has(column))
            .map((column) => `"${column}"`)
            .join(', ');
          db.exec(
            `INSERT INTO ${schema}."${table}" (${columns})
             SELECT ${columns} FROM old."${table}"`,
          );
          rows[table] = countOf(db, schema, table);
          if (rows[table] !== countOf(db, 'old', table))
            throw new Error(`${table}’s rows didn’t all arrive`);
        }
      }
      db.exec(
        `INSERT INTO cache.issue_search (rowid, key, summary, description, comments)
         SELECT rowid, key, summary, description, comments FROM old.issue_search`,
      );
      for (const dirty of ['issue_search_dirty', 'issue_mentions_dirty']) {
        db.exec(`DELETE FROM cache.${dirty}`);
        db.exec(
          `INSERT INTO cache.${dirty} (key) SELECT key FROM old.${dirty}`,
        );
      }
      for (const [table, schema] of [
        ['issue_search', 'cache'],
        ['issue_people', 'cache'],
      ] as const) {
        rows[table] = countOf(db, schema, table);
        if (rows[table] !== countOf(db, 'old', table))
          throw new Error(`${table}’s rows didn’t all arrive`);
      }
      const broken = db.prepare('PRAGMA foreign_key_check').all();
      if (broken.length > 0)
        throw new Error(
          `${broken.length} rows point at rows that aren’t there`,
        );
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    db.exec('DETACH DATABASE old');
    db.exec('PRAGMA main.wal_checkpoint(TRUNCATE)');
    db.exec('PRAGMA cache.wal_checkpoint(TRUNCATE)');
    db.close();
    open = false;
  } catch (error) {
    if (open) db.close();
    removeDatabaseFile(next);
    removeDatabaseFile(cacheFile);
    throw error;
  }
  // The old file aside first: stopped between the two, the next open
  // finds the new one complete beside it (`finishMove`).
  moveDatabaseFile(file, beforeSplitOf(file));
  moveDatabaseFile(next, file);
  return { rows };
}
