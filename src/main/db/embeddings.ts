// Search by meaning's embeddings cache (docs/plans/hybrid-search.md), in its
// own file, `embeddings.db`, beside the app's database: each passage text's
// vector, keyed by the embedding model and the text's hash, so rebuilding
// knowledge.db (which replaces every passage) never embeds an unchanged
// text again. Opened only by product knowledge's utility processes: the
// one that indexes writes it, the one that answers reads it.

import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { EMBEDDINGS_FILE } from '../accounts';
import { makePrivate, rowsOf, transaction, type Database } from './database';

/** The schema's version (`user_version`): a cache, so a new one starts empty. */
const SCHEMA = 1;
const BUSY_MS = 10_000;

const TABLE = `CREATE TABLE embeddings (
  model     TEXT NOT NULL,
  text_hash TEXT NOT NULL,
  -- float32, little-endian, length 1.
  vector    BLOB NOT NULL,
  PRIMARY KEY (model, text_hash)
) STRICT, WITHOUT ROWID`;

/** The cache's file, beside the app's database. */
export const embeddingsFile = (dbFile: string) =>
  path.join(path.dirname(dbFile), EMBEDDINGS_FILE);

export interface EmbeddingsCache {
  /** Of `hashes`, those with no vector for `model`. */
  missing(model: string, hashes: readonly string[]): string[];
  /** Stores vectors for `model`, by text hash. */
  put(model: string, vectors: ReadonlyMap<string, Float32Array>): void;
  /** `model`'s vectors for these hashes; hashes it has none for are left out. */
  get(model: string, hashes: readonly string[]): Map<string, Float32Array>;
  /** How many vectors `model` has: changes when the indexing process adds some. */
  count(model: string): number;
  /**
   * Changes whenever another connection writes the cache (the indexing
   * process embedding passages): a cheap way to know it changed, where
   * `count` reads every row.
   */
  version(): number;
  /** Drops `model`'s vectors for texts no passage has any more. */
  prune(model: string, keep: ReadonlySet<string>): number;
  /** Drops every vector of models other than `model` (one removed or replaced). */
  keepOnly(model: string | null): void;
}

/** Opens (or makes) the cache; one of another schema starts again empty. */
export function openEmbeddings(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
  makePrivate(file);
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  if (version !== SCHEMA) {
    db.exec('BEGIN');
    db.exec('DROP TABLE IF EXISTS embeddings');
    db.exec(TABLE);
    db.exec(`PRAGMA user_version = ${SCHEMA}`);
    db.exec('COMMIT');
  }
  return db;
}

const toBlob = (vector: Float32Array) =>
  new Uint8Array(vector.buffer, vector.byteOffset, vector.byteLength);

/** A copy, so the vector is aligned whatever the blob's offset. */
const fromBlob = (blob: Uint8Array) =>
  new Float32Array(
    blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.byteLength),
  );

/** Hashes in chunks, so an `IN` list never grows past what SQLite takes. */
const CHUNK = 500;
function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK)
    out.push(list.slice(i, i + CHUNK));
  return out;
}

export function createEmbeddingsCache(db: Database): EmbeddingsCache {
  const selectSome = db.prepare(
    `SELECT text_hash, vector FROM embeddings
     WHERE model = ? AND text_hash IN (SELECT value FROM json_each(?))`,
  );
  const selectHashes = db.prepare(
    `SELECT text_hash FROM embeddings
     WHERE model = ? AND text_hash IN (SELECT value FROM json_each(?))`,
  );
  const insert = db.prepare(
    `INSERT OR REPLACE INTO embeddings (model, text_hash, vector) VALUES (?, ?, ?)`,
  );
  const selectVersion = db.prepare('PRAGMA data_version');
  const selectCount = db.prepare(
    `SELECT COUNT(*) AS n FROM embeddings WHERE model = ?`,
  );
  const selectAllHashes = db.prepare(
    `SELECT text_hash FROM embeddings WHERE model = ?`,
  );
  const deleteOne = db.prepare(
    `DELETE FROM embeddings WHERE model = ? AND text_hash = ?`,
  );
  const deleteOthers = db.prepare(`DELETE FROM embeddings WHERE model != ?`);
  const deleteAll = db.prepare(`DELETE FROM embeddings`);

  return {
    missing(model, hashes) {
      const have = new Set<string>();
      for (const chunk of chunks([...new Set(hashes)])) {
        for (const row of rowsOf<{ text_hash: string }>(
          selectHashes.all(model, JSON.stringify(chunk)),
        ))
          have.add(row.text_hash);
      }
      return [...new Set(hashes)].filter((hash) => !have.has(hash));
    },
    put(model, vectors) {
      transaction(db, () => {
        for (const [hash, vector] of vectors)
          insert.run(model, hash, toBlob(vector));
      });
    },
    get(model, hashes) {
      const out = new Map<string, Float32Array>();
      for (const chunk of chunks([...new Set(hashes)])) {
        for (const row of rowsOf<{ text_hash: string; vector: Uint8Array }>(
          selectSome.all(model, JSON.stringify(chunk)),
        ))
          out.set(row.text_hash, fromBlob(row.vector));
      }
      return out;
    },
    version() {
      return (selectVersion.get() as { data_version: number }).data_version;
    },
    count(model) {
      return (selectCount.get(model) as { n: number }).n;
    },
    prune(model, keep) {
      const gone = rowsOf<{ text_hash: string }>(selectAllHashes.all(model))
        .map((row) => row.text_hash)
        .filter((hash) => !keep.has(hash));
      transaction(db, () => {
        for (const hash of gone) deleteOne.run(model, hash);
      });
      return gone.length;
    },
    keepOnly(model) {
      if (model === null) deleteAll.run();
      else deleteOthers.run(model);
    },
  };
}
