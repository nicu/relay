import { createHash } from 'node:crypto';
import { chmodSync, existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import { errorMessage } from '../../shared/errors';
import cacheSchema from './cache-schema.sql?raw';
import {
  ACCOUNT_PAST,
  migrationsFrom,
  type Migration,
  type MigrationCode,
} from './migration-list';
import { finishMove, moveToTwoFiles, removeDatabaseFile } from './split';
import { recordTables } from './tables';

export type { Migration } from './migration-list';

// An account's relay.db: what the user made, and the history only Relay
// keeps (docs/data-layer.md › Two files). Its migrations are every file in
// migrations/, in the order of its name (migration-list.ts), each applied
// once. `schema_migrations` records the names that have run, so a database
// opened by a build with other migrations (another branch's) keeps theirs
// and gets the ones it lacks. A shipped migration is never edited or
// renamed: add a file numbered after the last.
export const MIGRATIONS: Migration[] = migrationsFrom(
  import.meta.glob<string>('./migrations/*.sql', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  import.meta.glob<MigrationCode>('./migrations/*.ts', { eager: true }),
);

/**
 * The steps an account made before the split ran, Jira's tables and the
 * user's in one file: such an account still opens as it was until it moves
 * to the two files (docs/plans/foundations.md › Phase 5, part three).
 */
export const LEGACY_MIGRATIONS: Migration[] = migrationsFrom(
  import.meta.glob<string>('./legacy-migrations/*.sql', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  import.meta.glob<MigrationCode>('./legacy-migrations/*.ts', {
    eager: true,
  }),
  ACCOUNT_PAST,
);

/** The cache's file, beside the account's relay.db. */
export const CACHE_FILE = 'cache.db';

/** Where `file`'s cache is: beside it, or in memory with it. */
export const cacheFileOf = (file: string) =>
  file === ':memory:' ? ':memory:' : path.join(path.dirname(file), CACHE_FILE);

/**
 * The cache schema's version: a hash of what it says, comments and spacing
 * aside, so any change to a table rebuilds the cache and none is forgotten.
 */
export const CACHE_VERSION =
  createHash('sha256')
    .update(
      cacheSchema
        .replace(/--[^\n]*/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .digest()
    .readUInt32BE(0) & 0x7fffffff;

/** The schema's statements made in `cache`: each CREATE starts a line. */
const CACHE_STATEMENTS = cacheSchema.replace(
  /^CREATE (UNIQUE INDEX|INDEX|VIRTUAL TABLE|TABLE|VIEW|TRIGGER) /gm,
  'CREATE $1 cache.',
);

export type Database = DatabaseSync;

/**
 * A statement's rows (`.all()`) as its SELECT names them. SQLite can't tell
 * TypeScript a query's columns, so this is the one place a row's shape is
 * claimed rather than checked.
 */
export const rowsOf = <Row>(rows: Record<string, SQLOutputValue>[]) =>
  rows as unknown as Row[];

/** Open transactions per connection, so nested calls join the outer one. */
const depth = new WeakMap<Database, number>();

/**
 * Runs `work` in one transaction; rolls back if it throws. Called inside
 * another transaction, it joins it (the outer one commits or rolls back).
 */
export function transaction<T>(db: Database, work: () => T): T {
  const open = depth.get(db) ?? 0;
  if (open > 0) {
    depth.set(db, open + 1);
    try {
      return work();
    } finally {
      depth.set(db, open);
    }
  }
  db.exec('BEGIN');
  depth.set(db, 1);
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    depth.set(db, 0);
  }
}

/**
 * The app's database as the read worker opens it (reads/worker.ts): read
 * only, so it can never write what main owns; main made and migrated it
 * first. WAL lets it read while main writes, each read seeing what main
 * committed before it.
 */
export function openReadConnection(file: string): Database {
  const db = new DatabaseSync(file, { readOnly: true });
  db.exec('PRAGMA busy_timeout = 10000');
  // Read-only too: an attached file opens as the main one did.
  const cache = cacheFileOf(file);
  if (existsSync(cache)) db.prepare('ATTACH DATABASE ? AS cache').run(cache);
  return db;
}

/** Connections whose cache was just made again, its old version gone. */
const rebuilt = new WeakSet<Database>();

/**
 * Whether `db`'s cache was made again as it opened (another version's was
 * deleted): pending changes go back over the empty copy (features/outbox.ts).
 */
export const cacheRebuilt = (db: Database) => rebuilt.has(db);

/**
 * An account's database: relay.db at `file`, its cache attached as
 * `cache` (made, or made again at another version). One made before the
 * split (its tables but no baseline) is brought up to date and moved to the
 * two files first (split.ts); if the move fails it opens as it was, a
 * single file, and moves on the next open.
 */
export function openDatabase(file: string): Database {
  finishMove(file);
  const db = connect(file);
  if (isLegacy(db)) {
    bringUpToDate(db);
    if (file === ':memory:') return recorded(db);
    db.close();
    try {
      moveToTwoFiles(file, cacheFileOf(file), openTwoFiles);
    } catch (error) {
      // Main's error log lives in the database this was opening: the
      // console says why, and the old file is as it was.
      console.error(
        `Relay couldn’t move its database to two files, and opens it as it was: ${errorMessage(error)}`,
      );
      return recorded(connect(file));
    }
    return openDatabase(file);
  }
  const opened = openTwoFiles(file, db);
  return recorded(opened);
}

/** `file` opened, WAL, foreign keys on, readable by this user only. */
function connect(file: string): DatabaseSync {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  makePrivate(file);
  return db;
}

/** relay.db at `file`, migrated, its cache attached. */
function openTwoFiles(file: string, db = connect(file)): DatabaseSync {
  migrate(db);
  if (attachCache(db, cacheFileOf(file))) rebuilt.add(db);
  return db;
}

/** Every statement prepared from here on knows its tables (tables.ts). */
function recorded(db: DatabaseSync): Database {
  recordTables(db);
  return db;
}

/**
 * A database made before the split, up to the last of its own steps
 * (`LEGACY_MIGRATIONS`), as the move takes it.
 */
export function bringUpToDate(db: DatabaseSync) {
  const ran = migrate(db, LEGACY_MIGRATIONS);
  if (ran.some((migration) => migration.compacts)) compactIfFreed(db);
}

/** Made before the split: it has tables, and the baseline never ran. */
function isLegacy(db: DatabaseSync) {
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )
    .all() as { name: string }[];
  if (tables.length === 0) return false;
  if (!tables.some((table) => table.name === 'schema_migrations')) return true;
  return !db
    .prepare('SELECT 1 FROM schema_migrations WHERE name = ?')
    .get(MIGRATIONS[0].name);
}

/**
 * Attaches `file` as `cache`, made from the schema when it's new or at
 * another version (that one deleted first). Returns whether an old one went.
 */
function attachCache(db: DatabaseSync, file: string): boolean {
  const attach = () => db.prepare('ATTACH DATABASE ? AS cache').run(file);
  attach();
  const version = () =>
    (db.prepare('PRAGMA cache.user_version').get() as { user_version: number })
      .user_version;
  const found = version();
  if (found === CACHE_VERSION) {
    makePrivate(file);
    return false;
  }
  const replaced = found !== 0 || hasTables(db, 'cache');
  if (replaced) {
    db.exec('DETACH DATABASE cache');
    removeDatabaseFile(file);
    attach();
  }
  db.exec('PRAGMA cache.journal_mode = WAL');
  transaction(db, () => {
    db.exec(CACHE_STATEMENTS);
    db.exec(`PRAGMA cache.user_version = ${CACHE_VERSION}`);
  });
  makePrivate(file);
  return replaced;
}

const hasTables = (db: DatabaseSync, schema: string) =>
  !!db.prepare(`SELECT 1 FROM ${schema}.sqlite_master LIMIT 1`).get();

/** Free space worth giving back to the disk: below it, SQLite reuses it. */
export const COMPACT_AT_BYTES = 8 * 1024 * 1024;

/**
 * `VACUUM` once a migration freed much of the file: SQLite keeps a dropped
 * table's pages for reuse, so the file wouldn't shrink otherwise. Only
 * when at least `COMPACT_AT_BYTES` are free, so a new database (whose old
 * tables are made, then dropped) doesn't pay for it. Returns whether it ran.
 */
export function compactIfFreed(db: DatabaseSync, atBytes = COMPACT_AT_BYTES) {
  const { freelist_count: free } = db
    .prepare('PRAGMA freelist_count')
    .get() as { freelist_count: number };
  const { page_size: page } = db.prepare('PRAGMA page_size').get() as {
    page_size: number;
  };
  if (free * page < atBytes) return false;
  db.exec('VACUUM');
  return true;
}

/** The database and its WAL files readable and writable by this user only. */
export function makePrivate(file: string) {
  if (process.platform === 'win32' || file === ':memory:') return;
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      chmodSync(file + suffix, 0o600);
    } catch {
      // Not there yet (no WAL written) or not ours to change.
    }
  }
}

/**
 * Brings the database up to `migrations`: every one not recorded runs, in
 * order, each in its own transaction with its record. Names recorded that
 * this build doesn't know (another branch's, a newer build's) stay as they
 * are. A database from before the record (user_version counted the steps
 * run) is recorded first: the first user_version steps ran, but for those
 * whose `present` says otherwise. A step that fails says which, and why.
 * Returns the migrations that ran now.
 */
export function migrate(
  db: DatabaseSync,
  migrations = MIGRATIONS,
): Migration[] {
  const recorded = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
    )
    .get();
  if (!recorded) adoptUserVersion(db, migrations);
  const applied = new Set(
    (
      db.prepare('SELECT name FROM schema_migrations').all() as {
        name: string;
      }[]
    ).map((row) => row.name),
  );
  const record = db.prepare(
    'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)',
  );
  const ran: Migration[] = [];
  for (const migration of migrations) {
    const { name, step } = migration;
    if (applied.has(name)) continue;
    db.exec('BEGIN');
    try {
      if (typeof step === 'string') db.exec(step);
      else step(db);
      record.run(name, Date.now());
      db.exec('COMMIT');
      ran.push(migration);
    } catch (error) {
      db.exec('ROLLBACK');
      const unknown = [...applied].filter(
        (one) => !migrations.some((known) => known.name === one),
      );
      throw new Error(
        `Relay’s database couldn’t be brought up to date: migration ${name} failed (${errorMessage(
          error,
        )}).${
          unknown.length > 0
            ? ` It was last opened by a build with other migrations (${unknown.join(', ')}).`
            : ''
        }`,
        { cause: error },
      );
    }
  }
  // For a build from before the record, which counts: what it would skip.
  const { user_version: counted } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  if (counted < migrations.length) {
    db.exec(`PRAGMA user_version = ${migrations.length}`);
  }
  return ran;
}

/** The record started from user_version: the steps it counted, as they are. */
function adoptUserVersion(db: DatabaseSync, migrations: Migration[]) {
  const { user_version: counted } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  transaction(db, () => {
    db.exec(`CREATE TABLE schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    ) STRICT`);
    const record = db.prepare(
      'INSERT INTO schema_migrations (name, applied_at) VALUES (?, 0)',
    );
    for (const migration of migrations.slice(0, counted)) {
      if (migration.present && !migration.present(db)) continue;
      record.run(migration.name);
    }
  });
}
