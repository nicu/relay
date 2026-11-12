// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, migrate, openDatabase } from '../database';

const names = MIGRATIONS.map((migration) => migration.name);

const recorded = (db: DatabaseSync) =>
  (
    db.prepare('SELECT name FROM schema_migrations ORDER BY rowid').all() as {
      name: string;
    }[]
  ).map((row) => row.name);

const userVersion = (db: DatabaseSync) =>
  (db.prepare('PRAGMA user_version').get() as { user_version: number })
    .user_version;

const hasHandoff = (db: DatabaseSync) =>
  (
    db.prepare('PRAGMA table_info(conversation_messages)').all() as {
      name: string;
    }[]
  ).some((column) => column.name === 'handoff');

/** A database as a build before the record left it: these steps, counted. */
function counted(
  db: DatabaseSync,
  steps: (string | ((db: DatabaseSync) => void))[],
) {
  for (const step of steps) {
    if (typeof step === 'string') db.exec(step);
    else step(db);
  }
  db.exec(`PRAGMA user_version = ${steps.length}`);
}

/** Another branch's 0033: a table of its own at the same place. */
const OTHER_0033 = 'CREATE TABLE mail (id TEXT PRIMARY KEY) STRICT;';

let folder: string | null = null;
const fileDb = () => {
  folder = mkdtempSync(join(tmpdir(), 'relay-migrations-'));
  return join(folder, 'relay.db');
};

afterEach(() => {
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = null;
});

describe('migrations, recorded by name', () => {
  it('a fresh database runs every one and records each', () => {
    const db = openDatabase(':memory:');
    expect(recorded(db)).toEqual(names);
    expect(userVersion(db)).toBe(MIGRATIONS.length);
    expect(hasHandoff(db)).toBe(true);
  });

  it('a database counted by user_version keeps what ran and gets the rest', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    counted(
      old,
      MIGRATIONS.slice(0, 30).map((migration) => migration.step),
    );
    old.close();

    const db = openDatabase(file);

    expect(recorded(db)).toEqual(names);
    expect(hasHandoff(db)).toBe(true);
    db.close();
    // Opened again, nothing runs twice.
    const again = openDatabase(file);
    expect(recorded(again)).toEqual(names);
    again.close();
  });

  it('runs a migration a counted database skipped (another branch had its place)', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    counted(old, [
      ...MIGRATIONS.slice(0, 32).map((migration) => migration.step),
      OTHER_0033,
    ]);
    expect(hasHandoff(old)).toBe(false);
    old.close();

    const db = openDatabase(file);

    expect(hasHandoff(db)).toBe(true);
    expect(recorded(db)).toEqual(names);
    // Its own table is left as it was.
    expect(() => db.prepare('SELECT id FROM mail').all()).not.toThrow();
    db.close();
  });

  it('keeps working on a database counted past the steps it knows', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    counted(old, [
      ...MIGRATIONS.map((migration) => migration.step),
      OTHER_0033,
    ]);
    old.close();

    const db = openDatabase(file);

    expect(recorded(db)).toEqual(names);
    expect(userVersion(db)).toBe(MIGRATIONS.length + 1);
    db.close();
  });

  it('keeps migrations another build recorded, and runs those it lacks', () => {
    const file = fileDb();
    const other = new DatabaseSync(file);
    migrate(other, [
      ...MIGRATIONS.slice(0, 32),
      { name: '0033_mail', step: OTHER_0033 },
    ]);
    expect(hasHandoff(other)).toBe(false);
    other.close();

    const db = openDatabase(file);

    expect(hasHandoff(db)).toBe(true);
    expect(recorded(db)).toEqual([
      ...names.slice(0, 32),
      '0033_mail',
      '0033_agent_handoffs',
      ...names.slice(33),
    ]);
    db.close();
  });

  it('drops captures from a database that ran 0041_captures', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    const at = names.indexOf('0042_change_sets');
    migrate(old, [
      ...MIGRATIONS.slice(0, at),
      {
        name: '0041_captures',
        step: `CREATE TABLE captures (id TEXT PRIMARY KEY, text TEXT NOT NULL) STRICT;
               CREATE INDEX captures_created ON captures (text);`,
      },
      ...MIGRATIONS.slice(at, names.indexOf('0043_drop_captures')),
    ]);
    const item = old.prepare(
      `INSERT INTO knowledge_items (id, version, source, kind, occurred_at, ingested_at, hash, item)
       VALUES (?, 1, ?, ?, 0, 0, '', '{}')`,
    );
    item.run('capture:1', 'capture', 'capture');
    item.run('jira:ONE-1', 'jira', 'jira.issue');
    old
      .prepare(
        "INSERT INTO error_log (at, last_at, source, message) VALUES (0, 0, ?, 'x')",
      )
      .run('capture');
    old.close();

    const db = openDatabase(file);

    const tables = (
      db
        .prepare("SELECT name FROM sqlite_master WHERE name LIKE 'captures%'")
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toEqual([]);
    expect(
      db.prepare('SELECT id FROM knowledge_items ORDER BY id').all(),
    ).toEqual([{ id: 'jira:ONE-1' }]);
    expect(db.prepare('SELECT source FROM error_log').all()).toEqual([]);
    expect(recorded(db)).toContain('0041_captures');
    db.close();
  });

  it('drops data nothing reads: rule hits, and old versions but a doc’s', () => {
    const file = fileDb();
    const old = new DatabaseSync(file);
    migrate(old, MIGRATIONS.slice(0, names.indexOf('0045_drop_unread_data')));
    old
      .prepare(
        'INSERT INTO rule_hits (rule_id, subject, event_id, at, run_id) VALUES (?, ?, NULL, 0, 1)',
      )
      .run('status', 'PAY-1');
    const item = old.prepare(
      `INSERT INTO knowledge_items (id, version, source, kind, occurred_at, ingested_at, hash, item)
       VALUES (?, ?, 'x', ?, 0, 0, '', '{}')`,
    );
    item.run('jira:ONE-1', 1, 'jira.issue');
    item.run('jira:ONE-1', 2, 'jira.issue');
    item.run('doc:https://docs.example.com', 1, 'doc.page');
    item.run('doc:https://docs.example.com', 2, 'doc.page');
    old.close();

    const db = openDatabase(file);

    expect(
      db
        .prepare("SELECT name FROM sqlite_master WHERE name LIKE 'rule_hits%'")
        .all(),
    ).toEqual([]);
    expect(
      db
        .prepare('SELECT id, version FROM knowledge_items ORDER BY id, version')
        .all()
        .map((row) => ({ ...row })),
    ).toEqual([
      { id: 'doc:https://docs.example.com', version: 1 },
      { id: 'doc:https://docs.example.com', version: 2 },
      { id: 'jira:ONE-1', version: 2 },
    ]);
    db.close();
  });

  it('says which migration failed, and that another build opened it', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, [
      { name: '0001_a', step: 'CREATE TABLE a (id TEXT) STRICT;' },
      { name: '9001_theirs', step: 'CREATE TABLE b (id TEXT) STRICT;' },
    ]);

    expect(() =>
      migrate(db, [
        { name: '0001_a', step: 'CREATE TABLE a (id TEXT) STRICT;' },
        { name: '0002_b', step: 'CREATE TABLE b (id TEXT) STRICT;' },
      ]),
    ).toThrow(
      /migration 0002_b failed \(.*already exists.*\)\. It was last opened by a build with other migrations \(9001_theirs\)\./,
    );
    // Nothing of the failed step is recorded.
    expect(recorded(db)).toEqual(['0001_a', '9001_theirs']);
  });
});
