// @vitest-environment node
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CACHE_FILE,
  CACHE_VERSION,
  cacheRebuilt,
  LEGACY_MIGRATIONS,
  migrate,
  openDatabase,
  openReadConnection,
} from '../database';

let folder: string | null = null;
const fileDb = () => {
  folder = mkdtempSync(join(tmpdir(), 'relay-two-files-'));
  return join(folder, 'relay.db');
};

afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = null;
});

const ISSUE = `INSERT INTO issues (key, id, project_key, summary, status_id,
  status_name, status_category, issue_type, created_at, updated_at, raw)
  VALUES ('NW-1', '10', 'NW', 'Empty price list', '1', 'To Do', 'new',
  'Task', 0, 0, '{}')`;
const SETTING = `INSERT INTO settings (key, value) VALUES ('tabs', '[]')`;

const count = (db: DatabaseSync, table: string) =>
  (db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;

const schemas = (db: DatabaseSync) =>
  (db.prepare('PRAGMA database_list').all() as { name: string }[]).map(
    (row) => row.name,
  );

/** Each table's columns, index, trigger and view, by name, in `schema`s. */
function shape(db: DatabaseSync, schemaNames: string[]) {
  const objects = schemaNames.flatMap(
    (schema) =>
      db
        .prepare(
          `SELECT type, name FROM "${schema}".sqlite_master
           WHERE name NOT LIKE 'sqlite_%' AND name != 'schema_migrations'`,
        )
        .all()
        .map((row) => ({ ...row, schema })) as {
        type: string;
        name: string;
        schema: string;
      }[],
  );
  return Object.fromEntries(
    objects
      .map(({ type, name, schema }) => [
        `${type} ${name}`,
        type === 'table'
          ? (
              db.prepare(`PRAGMA "${schema}".table_info("${name}")`).all() as {
                name: string;
              }[]
            ).map((column) => column.name)
          : true,
      ])
      .sort(([a], [b]) => String(a).localeCompare(String(b))),
  );
}

describe('an account’s two files', () => {
  it('a new account makes relay.db and its cache beside it, each holding its own', () => {
    const file = fileDb();
    const db = openDatabase(file);
    expect(existsSync(join(folder ?? '', CACHE_FILE))).toBe(true);
    expect(schemas(db)).toEqual(['main', 'cache']);
    const tablesOf = (schema: string) =>
      (
        db
          .prepare(
            `SELECT name FROM ${schema}.sqlite_master WHERE type = 'table'`,
          )
          .all() as { name: string }[]
      ).map((row) => row.name);
    expect(tablesOf('cache')).toEqual(
      expect.arrayContaining(['issues', 'issue_comments', 'sync_state']),
    );
    expect(tablesOf('main')).toEqual(
      expect.arrayContaining(['rules', 'outbox', 'inbox_events']),
    );
    expect(tablesOf('main')).not.toContain('issues');
    expect(cacheRebuilt(db)).toBe(false);
    db.close();
  });

  it('hold together what the steps before the split made, but issues’ unused seen_at', () => {
    const split = openDatabase(':memory:');
    const legacy = new DatabaseSync(':memory:');
    migrate(legacy, LEGACY_MIGRATIONS);
    const before = shape(legacy, ['main']);
    const issues = before['table issues'] as string[];
    before['table issues'] = issues.filter((column) => column !== 'seen_at');
    expect(shape(split, ['main', 'cache'])).toEqual(before);
  });

  it('a cache at another version is made again, relay.db’s rows kept', () => {
    const file = fileDb();
    const db = openDatabase(file);
    db.exec(ISSUE);
    db.exec(SETTING);
    db.close();
    const cache = new DatabaseSync(join(folder ?? '', CACHE_FILE));
    cache.exec(`PRAGMA user_version = ${CACHE_VERSION === 1 ? 2 : 1}`);
    cache.close();

    const again = openDatabase(file);
    expect(cacheRebuilt(again)).toBe(true);
    expect(count(again, 'issues')).toBe(0);
    expect(count(again, 'settings')).toBe(1);
    expect(
      (
        again.prepare('PRAGMA cache.user_version').get() as {
          user_version: number;
        }
      ).user_version,
    ).toBe(CACHE_VERSION);
    again.close();
  });

  it('a cache at this version is kept as it is', () => {
    const file = fileDb();
    const db = openDatabase(file);
    db.exec(ISSUE);
    db.close();
    const again = openDatabase(file);
    expect(cacheRebuilt(again)).toBe(false);
    expect(count(again, 'issues')).toBe(1);
    again.close();
  });

  it('an account made before the split opens as it was, one file', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    migrate(old, LEGACY_MIGRATIONS);
    old.exec(ISSUE);
    old.close();

    const db = openDatabase(file);
    expect(schemas(db)).toEqual(['main']);
    expect(existsSync(join(folder ?? '', CACHE_FILE))).toBe(false);
    expect(count(db, 'issues')).toBe(1);
    db.close();
  });

  it('the read worker’s connection reads both, and writes neither', () => {
    const file = fileDb();
    const main = openDatabase(file);
    main.exec(ISSUE);
    const read = openReadConnection(file);
    expect(
      read
        .prepare(
          'SELECT i.key, s.seen_at FROM issues i LEFT JOIN issue_seen s ON s.key = i.key',
        )
        .all(),
    ).toEqual([{ key: 'NW-1', seen_at: null }]);
    expect(() => read.exec("DELETE FROM issues WHERE key = 'NW-1'")).toThrow(
      /readonly/,
    );
    expect(() => read.exec(SETTING)).toThrow(/readonly/);
    read.close();
    main.close();
  });
});
