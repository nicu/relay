// @vitest-environment node
import { existsSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BEFORE_SPLIT_FILE } from '../split';
import {
  CACHE_FILE,
  CACHE_VERSION,
  cacheRebuilt,
  LEGACY_MIGRATIONS,
  migrate,
  MIGRATIONS,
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
    // And the steps since, which a moved account runs after its baseline.
    migrate(
      legacy,
      MIGRATIONS.filter((step) => !step.name.startsWith('0001_')),
    );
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

/** A one-file database as a build before the split left it, with rows of each kind. */
function oldAccount(file: string) {
  const db = new DatabaseSync(file);
  migrate(db, LEGACY_MIGRATIONS);
  db.exec(`INSERT INTO issues (key, id, project_key, summary, status_id,
    status_name, status_category, issue_type, created_at, updated_at, raw, seen_at)
    VALUES ('NW-1', '10', 'NW', 'Empty price list', '1', 'To Do', 'new',
    'Task', 0, 0, '{"fields":{"assignee":{"accountId":"ada","displayName":"Ada"}}}', 9)`);
  db.exec(
    `INSERT INTO issue_lists (list, issue_key, position, at) VALUES ('assigned', 'NW-1', 0, 0)`,
  );
  db.exec(`INSERT INTO issue_search (rowid, key, summary, description, comments)
    VALUES (10, 'NW-1', 'Empty price list', '', '')`);
  db.exec(`DELETE FROM issue_search_dirty`);
  db.exec(`DELETE FROM issue_mentions_dirty`);
  db.exec(`INSERT INTO issue_mentions_dirty (key) VALUES ('NW-1')`);
  db.exec(`INSERT INTO issue_seen (key, seen_at) VALUES ('NW-1', 9)`);
  db.exec(`INSERT INTO inbox_events (id, issue_key, type, at, payload)
    VALUES ('e1', 'NW-1', 'comment', 1, '{}')`);
  db.exec(`INSERT INTO event_levels (event_id, level, rule_ids, decided_at)
    VALUES ('e1', 'needs_me', '[]', 1)`);
  db.exec(SETTING);
  return db;
}

describe('an account made before the split', () => {
  it('moves to the two files on open, every row kept and the old file set aside', () => {
    const file = fileDb();
    oldAccount(file).close();

    const db = openDatabase(file);
    expect(schemas(db)).toEqual(['main', 'cache']);
    expect(count(db, 'issues')).toBe(1);
    expect(count(db, 'issue_lists')).toBe(1);
    expect(count(db, 'settings')).toBe(1);
    expect(db.prepare('SELECT level FROM event_levels').all()).toEqual([
      { level: 'needs_me' },
    ]);
    expect(db.prepare('SELECT seen_at FROM issue_seen').all()).toEqual([
      { seen_at: 9 },
    ]);
    // Its people made again from the issue; its index and what waited to be
    // indexed, as they were.
    expect(db.prepare('SELECT assignee_id FROM issue_people').all()).toEqual([
      { assignee_id: 'ada' },
    ]);
    expect(
      db
        .prepare(
          "SELECT key FROM issue_search WHERE issue_search MATCH 'price'",
        )
        .all(),
    ).toEqual([{ key: 'NW-1' }]);
    expect(count(db, 'issue_search_dirty')).toBe(0);
    expect(db.prepare('SELECT key FROM issue_mentions_dirty').all()).toEqual([
      { key: 'NW-1' },
    ]);
    expect(cacheRebuilt(db)).toBe(false);
    db.close();

    const dir = folder ?? '';
    expect(existsSync(join(dir, BEFORE_SPLIT_FILE))).toBe(true);
    expect(existsSync(join(dir, 'relay.db.next'))).toBe(false);
    const kept = new DatabaseSync(join(dir, BEFORE_SPLIT_FILE));
    expect(count(kept, 'issues')).toBe(1);
    kept.close();
  });

  it('opens as it was when the move fails, and leaves nothing new', () => {
    const file = fileDb();
    const old = oldAccount(file);
    // A level whose event is gone: the move checks every row's links.
    old.exec('PRAGMA foreign_keys = OFF');
    old.exec(`INSERT INTO event_levels (event_id, level, rule_ids, decided_at)
      VALUES ('gone', 'hidden', '[]', 1)`);
    old.close();
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const db = openDatabase(file);
    expect(said).toHaveBeenCalledWith(
      expect.stringMatching(/opens it as it was/),
    );
    said.mockRestore();
    expect(schemas(db)).toEqual(['main']);
    expect(count(db, 'issues')).toBe(1);
    const dir = folder ?? '';
    for (const name of [CACHE_FILE, 'relay.db.next', BEFORE_SPLIT_FILE])
      expect(existsSync(join(dir, name))).toBe(false);
    db.close();
  });

  it('finishes a move stopped once the old file was set aside', () => {
    const file = fileDb();
    oldAccount(file).close();
    openDatabase(file).close();
    // As if it stopped before the new file took the old one's place.
    renameSync(file, `${file}.next`);

    const db = openDatabase(file);
    expect(schemas(db)).toEqual(['main', 'cache']);
    expect(count(db, 'issues')).toBe(1);
    expect(count(db, 'settings')).toBe(1);
    db.close();
  });
});
