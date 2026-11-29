// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import {
  bringUpToDate,
  compactIfFreed,
  LEGACY_MIGRATIONS as MIGRATIONS,
  migrate,
  openDatabase,
} from '../database';
import { migrationsFrom, numberingProblems } from '../migration-list';

const names = MIGRATIONS.map((migration) => migration.name);

/** A database made before the split, brought up to date as the move does. */
const openLegacy = (file: string) => {
  const db = new DatabaseSync(file);
  bringUpToDate(db);
  return db;
};

/** `file` migrated up to (not including) `name`: an older build's database. */
const migratedBefore = (file: string, name: string) => {
  const db = new DatabaseSync(file);
  migrate(db, MIGRATIONS.slice(0, names.indexOf(name)));
  return db;
};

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

// An account's database before the split (legacy-migrations/): how its
// steps are recorded and run, which the split's baseline relies on too.
describe('migrations, recorded by name', () => {
  it('a fresh database runs every one and records each', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, MIGRATIONS);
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

    const db = openLegacy(file);

    expect(recorded(db)).toEqual(names);
    expect(hasHandoff(db)).toBe(true);
    db.close();
    // Opened again, nothing runs twice.
    const again = openLegacy(file);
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

    const db = openLegacy(file);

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

    const db = openLegacy(file);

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

    const db = openLegacy(file);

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

    // Read before 0057 drops the log.
    const db = migratedBefore(file, '0057_drop_product_knowledge');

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

    const db = migratedBefore(file, '0057_drop_product_knowledge');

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

  it('drops product knowledge: its log, doc sources and the git rules', () => {
    const file = fileDb();
    const old = migratedBefore(file, '0057_drop_product_knowledge');
    old
      .prepare(
        `INSERT INTO knowledge_items (id, version, source, kind, occurred_at, ingested_at, hash, item)
         VALUES ('jira:ONE-1', 1, 'jira', 'jira.issue', 0, 0, '', '{}')`,
      )
      .run();
    old.close();

    const db = openLegacy(file);

    const tables = (
      db
        .prepare(
          "SELECT name FROM sqlite_master WHERE name IN ('knowledge_items', 'knowledge_corrections', 'doc_fetches', 'project_docs')",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    expect(tables).toEqual([]);
    expect(recorded(db)).toContain('0057_drop_product_knowledge');
    db.close();
  });

  it('gives the dropped log’s space back to the disk, once', () => {
    const file = fileDb();
    const old = migratedBefore(file, '0057_drop_product_knowledge');
    const item = old.prepare(
      `INSERT INTO knowledge_items (id, version, source, kind, occurred_at, ingested_at, hash, item)
       VALUES (?, 1, 'jira', 'jira.issue', 0, 0, '', ?)`,
    );
    // About 10 MB: over the bar, as a real log is.
    const body = JSON.stringify({ text: 'x'.repeat(5000) });
    old.exec('BEGIN');
    for (let i = 0; i < 2000; i++) item.run(`jira:ONE-${i}`, body);
    old.exec('COMMIT');
    const pages = (db: DatabaseSync) =>
      (db.prepare('PRAGMA page_count').get() as { page_count: number })
        .page_count;
    const before = pages(old);
    old.close();

    const db = openLegacy(file);

    expect(
      (db.prepare('PRAGMA freelist_count').get() as { freelist_count: number })
        .freelist_count,
    ).toBe(0);
    expect(pages(db)).toBeLessThan(before / 4);
    db.close();
  });

  it('leaves a new database as it is: too little is free to compact', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, MIGRATIONS);
    expect(compactIfFreed(db)).toBe(false);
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

describe('0059, the read cache', () => {
  it('takes up when each read was made, so upgrading refetches nothing', () => {
    folder = mkdtempSync(join(tmpdir(), 'relay-read-cache-'));
    const file = join(folder, 'relay.db');
    const old = migratedBefore(file, '0059_read_cache');
    const at = 1_795_000_000_000;
    old
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?)')
      .run('jira.readAt', JSON.stringify({ fields: at, 'versions:NW': at }));
    old.close();

    const db = openLegacy(file);
    expect(
      db.prepare('SELECT id, at, failed FROM jira_reads ORDER BY id').all(),
    ).toEqual([
      { id: 'fields', at, failed: null },
      { id: 'versions:NW', at, failed: null },
    ]);
    expect(
      db.prepare("SELECT 1 FROM settings WHERE key = 'jira.readAt'").all(),
    ).toEqual([]);
    db.close();
  });
});

describe('0060, the issues’ indexes', () => {
  it('find a project’s, an epic’s and a parent’s issues, and an issue’s lists, without reading every row', () => {
    const db = openDatabase(':memory:');
    const plan = (sql: string) =>
      (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
        .map((row) => row.detail)
        .join(' ');
    expect(plan("SELECT key FROM issues WHERE project_key = 'NW'")).toMatch(
      /issues_project_key/,
    );
    expect(plan("SELECT key FROM issues WHERE epic_key = 'NW-1'")).toMatch(
      /issues_epic_key/,
    );
    expect(plan("SELECT key FROM issues WHERE parent_key = 'NW-1'")).toMatch(
      /issues_parent_key/,
    );
    expect(
      plan("SELECT list FROM issue_lists WHERE issue_key = 'NW-1'"),
    ).toMatch(/issue_lists_issue_key/);
    db.close();
  });
});

describe('migrations, from their folder', () => {
  it('are in the order databases counted them before the record', () => {
    // adoptUserVersion takes the first user_version of these as run.
    expect(names.slice(0, 33)).toEqual([
      ...Array.from({ length: 23 }, (_, i) =>
        expect.stringMatching(
          new RegExp(`^${String(i + 1).padStart(4, '0')}_`),
        ),
      ),
      '0024_missing_issue_field_columns',
      '0025_repo_questions',
      '0026_rule_cards',
      '0027_summary_matches',
      '0028_activity',
      '0029_worklog_drafts',
      '0030_draft_evidence',
      '0031_drop_unassigned_drafts',
      '0032_draft_runs',
      '0033_agent_handoffs',
    ]);
  });

  it('take what a step’s .ts says beside its SQL, or the step itself', () => {
    const byName = new Map(MIGRATIONS.map((m) => [m.name, m]));
    expect(typeof byName.get('0024_missing_issue_field_columns')?.step).toBe(
      'function',
    );
    expect(typeof byName.get('0033_agent_handoffs')?.step).toBe('string');
    expect(byName.get('0033_agent_handoffs')?.present).toBeTypeOf('function');
    expect(byName.get('0057_drop_product_knowledge')?.compacts).toBe(true);
  });

  it('are sorted by name, whatever order the files come in', () => {
    const list = migrationsFrom(
      { './m/0002_b.sql': 'B', './m/0001_a.sql': 'A' },
      { './m/0003_c.ts': { step: () => undefined } },
    );
    expect(list.map((m) => m.name)).toEqual(['0001_a', '0002_b', '0003_c']);
  });

  it('refuse a number two share, one skipped, or a step said twice or not at all', () => {
    expect(numberingProblems(['0001_a', '0001_b', '0003_c'])).toEqual([
      '0001_a and 0001_b share 0001',
      'no migration is numbered 0002',
    ]);
    expect(() =>
      migrationsFrom(
        { './m/0001_a.sql': 'A' },
        { './m/0001_a.ts': { step: () => undefined }, './m/0002_b.ts': {} },
      ),
    ).toThrow(/0001_a has both SQL and a step; 0002_b has no SQL and no step/);
  });

  it('let the numbering that shipped before the check stand', () => {
    expect(
      numberingProblems(['0001_a', '0001_b', '0003_c'], {
        shared: ['0001'],
        missing: ['0002'],
      }),
    ).toEqual([]);
  });
});
