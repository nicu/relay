// @vitest-environment node
// The move to two files on a real account's database (docs/plans/
// foundations.md › Phase 5, Risks): a copy is brought up to date and moved
// as the app would on its first open, then every table of the new pair is
// counted against the old file. The file named is never written: quit Relay
// first, so what it holds is all in the file.
//
//   RELAY_DB="/path/to/relay.db" npm run eval:split
//
// Skipped without RELAY_DB, so the normal test run never reads one.

import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../database';
import { BEFORE_SPLIT_FILE } from '../split';

const DB = process.env.RELAY_DB;

const tablesIn = (db: DatabaseSync, schema: string) =>
  (
    db
      .prepare(
        // The full-text index's own tables aside, counted as `issue_search`.
        `SELECT name FROM ${schema}.sqlite_master WHERE type = 'table'
         AND name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'
         AND (name NOT GLOB 'issue_search_*' OR name = 'issue_search_dirty')`,
      )
      .all() as { name: string }[]
  ).map((row) => row.name);

const countOf = (db: DatabaseSync, schema: string, table: string) =>
  (
    db.prepare(`SELECT count(*) AS n FROM ${schema}."${table}"`).get() as {
      n: number;
    }
  ).n;

describe.skipIf(!DB)('the move to two files, on a real database', () => {
  it('keeps every row of every table', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'relay-split-'));
    try {
      if (!existsSync(DB!)) throw new Error(`There’s no database at ${DB}.`);
      const copy = path.join(dir, 'relay.db');
      for (const suffix of ['', '-wal'])
        if (existsSync(DB! + suffix)) copyFileSync(DB! + suffix, copy + suffix);
      const started = performance.now();
      const db = openDatabase(copy);
      const took = Math.round(performance.now() - started);
      expect(
        (db.prepare('PRAGMA database_list').all() as { name: string }[]).map(
          (row) => row.name,
        ),
      ).toEqual(['main', 'cache']);
      // Not there: it was made after the split, so nothing moved.
      const kept = path.join(dir, BEFORE_SPLIT_FILE);
      if (!existsSync(kept))
        throw new Error('That database is already two files: nothing moved.');
      db.prepare('ATTACH DATABASE ? AS old').run(kept);
      const lines: string[] = [];
      for (const schema of ['main', 'cache'])
        for (const table of tablesIn(db, schema)) {
          const now = countOf(db, schema, table);
          const before = countOf(db, 'old', table);
          lines.push(
            `${schema}.${table}: ${now}${now === before ? '' : ` (was ${before})`}`,
          );
          expect(`${table} ${now}`).toBe(`${table} ${before}`);
        }
      console.log(`Moved in ${took} ms.\n${lines.join('\n')}`);
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
