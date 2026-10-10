import { DatabaseSync } from 'node:sqlite';
import init from './migrations/0001_init.sql?raw';
import issues from './migrations/0002_issues.sql?raw';
import worklogs from './migrations/0003_worklogs.sql?raw';
import inbox from './migrations/0004_inbox.sql?raw';

// Applied in order; PRAGMA user_version records how many have run.
// A shipped migration is never edited: append a new one.
const MIGRATIONS = [init, issues, worklogs, inbox];

export type Database = DatabaseSync;

/** Runs `work` in one transaction; rolls back if it throws. */
export function transaction<T>(db: Database, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync) {
  const { user_version: applied } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  for (let index = applied; index < MIGRATIONS.length; index++) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[index]);
      db.exec(`PRAGMA user_version = ${index + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
