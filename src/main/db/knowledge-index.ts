// Product knowledge's index in its own file (docs/plans/product-knowledge.md
// §7): `knowledge.db` beside the app's database, opened only by product
// knowledge's utility processes (knowledge/worker.ts). Rebuildable from the
// log, so a schema it doesn't match is dropped and made again, not migrated.

import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { KNOWLEDGE_FILE } from '../accounts';
import { makePrivate, type Database } from './database';
import { PROJECTION_TABLES } from './knowledge';
import schema from './knowledge-index.sql?raw';

/**
 * The schema's version (`user_version`); bump it when the schema changes
 * (5: a passage's search row shares its rowid, so a run writes only what changed).
 */
const INDEX_SCHEMA = 5;

/** Tables earlier schemas had, dropped from an index made by them. */
const EARLIER_TABLES = [
  'knowledge_concepts',
  'knowledge_concept_terms',
  'knowledge_mentions',
  'knowledge_statements',
  'knowledge_statement_concepts',
  'knowledge_code',
  'knowledge_code_concepts',
  'knowledge_code_origins',
];

/** Bytes an emptied WAL keeps. */
const WAL_LIMIT = 64 * 1024 * 1024;

/** How long a connection waits for another's write before failing. */
const BUSY_MS = 10_000;

/** The index's file, beside the app's database. */
export const knowledgeIndexFile = (dbFile: string) =>
  path.join(path.dirname(dbFile), KNOWLEDGE_FILE);

/** Opens (or makes) the index; a stale schema starts again empty. */
export function openKnowledgeIndex(file: string): Database {
  const index = new DatabaseSync(file);
  index.exec('PRAGMA journal_mode = WAL');
  index.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
  // An emptied WAL shrinks back to this, not to the largest run's size.
  index.exec(`PRAGMA journal_size_limit = ${WAL_LIMIT}`);
  makePrivate(file);
  const { user_version: version } = index
    .prepare('PRAGMA user_version')
    .get() as { user_version: number };
  if (version !== INDEX_SCHEMA) {
    index.exec('BEGIN');
    for (const table of [
      ...PROJECTION_TABLES,
      'knowledge_runs',
      ...EARLIER_TABLES,
    ]) {
      index.exec(`DROP TABLE IF EXISTS ${table}`);
    }
    index.exec(schema);
    index.exec(`PRAGMA user_version = ${INDEX_SCHEMA}`);
    index.exec('COMMIT');
  }
  return index;
}

/**
 * The app's database as a utility process opens it, for the log and the
 * corrections: main made and migrated it, and goes on writing it.
 */
export function openKnowledgeLog(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
  return db;
}
