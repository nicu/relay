import { itemHash, logHash } from '../../shared/knowledge/project';
import type {
  ItemKind,
  KnowledgeSet,
  Passage,
  ProjectionInputs,
  SourceItem,
} from '../../shared/knowledge/types';
import { rowsOf, transaction, type Database } from './database';

/** One stored version of an item. */
export interface ItemVersion {
  item: SourceItem;
  version: number;
  ingestedAt: number;
  hash: string;
}

/** An index run, as recorded. */
export interface KnowledgeRun extends ProjectionInputs {
  id: number;
  knowledgeHash: string;
  startedAt: number;
  finishedAt: number;
  counts: Record<keyof KnowledgeSet, number>;
}

/**
 * Product knowledge's storage (docs/plans/product-knowledge.md §3): the
 * append-only log of source items (the app's database), and the index an
 * index run writes whole (its own file): passages for search.
 */
export interface KnowledgeRepository {
  /**
   * Appends each item whose content differs from its latest version (a new
   * item is version 1). Returns how many were appended.
   */
  appendItems(items: readonly SourceItem[], ingestedAt: number): number;
  /** The latest version of every item. */
  latestItems(): SourceItem[];
  /**
   * The latest items the passage extractors read: issues, comments,
   * commits and the docs at HEAD.
   */
  projectedItems(): SourceItem[];
  /** The log's hash (`logHash`), from stored hashes: no item is read. */
  logHash(): string;
  /**
   * Changes whenever an item is appended (its newest row), at no cost: the
   * log only grows, and only versions older than an item's latest are ever
   * deleted. What a cache of the latest items checks, not `logHash`, which
   * reads every item's hash.
   */
  logStamp(): number;
  /** Every version of one item, oldest first. */
  itemVersions(id: string): ItemVersion[];
  /** The latest version of every item of these kinds, by id. */
  latestItemsOfKind(kinds: readonly ItemKind[]): SourceItem[];
  /**
   * Passages matching an FTS5 expression (`searchExpression`), best first by
   * BM25, ties by id.
   */
  searchPassages(
    match: string,
    limit: number,
    kinds?: readonly string[],
    /** Only passages of these items (`doc:<url>`), when given. */
    itemIds?: readonly string[],
  ): string[];
  /** Replaces the index with `set`, and records the run. */
  writeProjection(
    set: KnowledgeSet,
    run: Omit<KnowledgeRun, 'id' | 'counts'>,
  ): KnowledgeRun;
  lastRun(): KnowledgeRun | undefined;
  /** The index as stored, in the order `project` gives it. */
  readProjection(): KnowledgeSet;
  /** Passages by id, in the order asked; ids not found are left out. */
  passagesByIds(ids: readonly string[]): Passage[];
}

interface RunRow {
  id: number;
  log_hash: string;
  extractors_hash: string;
  knowledge_hash: string;
  started_at: number;
  finished_at: number;
  counts: string;
}

/** The index's tables a run replaces (`knowledge_runs` it appends to). */
export const PROJECTION_TABLES = [
  'knowledge_passages',
  'knowledge_passage_search',
];

export { itemHash };

/**
 * An FTS5 expression for any of these words or phrases, each quoted so
 * nothing in it is read as syntax; null when there's nothing to look for.
 */
export function searchExpression(terms: readonly string[]): string | null {
  const quoted = [
    ...new Set(
      terms
        .map((term) => term.replace(/\s+/g, ' ').trim())
        .filter((term) => /[\p{L}\p{N}]/u.test(term)),
    ),
  ].map((term) => `"${term.replace(/"/g, '""')}"`);
  return quoted.length ? quoted.join(' OR ') : null;
}

/**
 * Folds the WAL into the index and empties it after a run, so it never
 * grows with runs: a reader still busy then just leaves it for the next.
 */
function checkpoint(index: Database) {
  try {
    index.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  } catch {
    // Busy: the next run's checkpoint takes it.
  }
}

/** The index's reads and writes, on the index's own connection. */
function indexStatements(index: Database) {
  const prepare = (sql: string) => index.prepare(sql);
  return {
    index,
    selectSearch: prepare(
      `SELECT passage_id FROM knowledge_passage_search
       WHERE knowledge_passage_search MATCH ?
       ORDER BY bm25(knowledge_passage_search), passage_id
       LIMIT ?`,
    ),
    selectSearchOfKinds: prepare(
      `SELECT s.passage_id FROM knowledge_passage_search s
       JOIN knowledge_passages p ON p.id = s.passage_id
       WHERE knowledge_passage_search MATCH ?
         AND p.kind IN (SELECT value FROM json_each(?))
       ORDER BY bm25(knowledge_passage_search), s.passage_id
       LIMIT ?`,
    ),
    selectSearchOfItems: prepare(
      `SELECT s.passage_id FROM knowledge_passage_search s
       JOIN knowledge_passages p ON p.id = s.passage_id
       WHERE knowledge_passage_search MATCH ?
         AND p.kind IN (SELECT value FROM json_each(?))
         AND p.item_id IN (SELECT value FROM json_each(?))
       ORDER BY bm25(knowledge_passage_search), s.passage_id
       LIMIT ?`,
    ),
    insertPassage: prepare(
      `INSERT INTO knowledge_passages (id, item_id, kind, written_at, passage) VALUES (?, ?, ?, ?, ?)`,
    ),
    insertSearch: prepare(
      `INSERT INTO knowledge_passage_search (rowid, passage_id, text, heading) VALUES (?, ?, ?, ?)`,
    ),
    selectStoredPassages: prepare(
      `SELECT rowid, id, passage FROM knowledge_passages`,
    ),
    deletePassage: prepare(`DELETE FROM knowledge_passages WHERE rowid = ?`),
    deleteSearch: prepare(
      `DELETE FROM knowledge_passage_search WHERE rowid = ?`,
    ),
    insertRun: prepare(
      `INSERT INTO knowledge_runs
         (log_hash, extractors_hash, knowledge_hash, started_at, finished_at, counts)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ),
    selectLastRun: prepare(
      `SELECT * FROM knowledge_runs ORDER BY id DESC LIMIT 1`,
    ),
    selectAllPassages: prepare(
      `SELECT passage FROM knowledge_passages ORDER BY id`,
    ),
    selectPassages: prepare(
      `SELECT id, passage FROM knowledge_passages
       WHERE id IN (SELECT value FROM json_each(?))`,
    ),
  };
}

type IndexStatements = ReturnType<typeof indexStatements>;

/**
 * The repository over the log (`db`, the app's database) and, where it's
 * open, the index (`index`, its own file): main appends to the log; the
 * utility processes read it and own the index.
 */
export function createKnowledgeRepository(
  db: Database,
  index?: Database,
): KnowledgeRepository {
  const selectLatestHashes = db.prepare(
    `SELECT id, hash FROM knowledge_items AS one
     WHERE version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)`,
  );
  const selectStamp = db.prepare(
    `SELECT IFNULL(MAX(rowid), 0) AS stamp FROM knowledge_items`,
  );
  const latestHash = db.prepare(
    `SELECT version, hash FROM knowledge_items WHERE id = ? ORDER BY version DESC LIMIT 1`,
  );
  // Only docs read an item's earlier versions (doc-queries: what a doc said
  // before); everything else reads the latest, so its older ones go.
  const dropOlder = db.prepare(
    `DELETE FROM knowledge_items WHERE id = ? AND version < ? AND kind != 'doc.page'`,
  );
  const insertItem = db.prepare(
    `INSERT INTO knowledge_items (id, version, source, kind, occurred_at, ingested_at, hash, item)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectLatest = db.prepare(
    `SELECT item FROM knowledge_items AS one
     WHERE version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)
     ORDER BY id`,
  );
  // What the passage extractors read: issues, comments, commits, the
  // files at HEAD (docs) and doc snapshots; never trees, changelogs or old
  // file versions.
  const selectProjected = db.prepare(
    `SELECT item FROM knowledge_items AS one
     WHERE kind IN ('jira.issue', 'jira.comment', 'git.commit', 'git.file', 'doc.page')
       AND (kind != 'git.file' OR one.id GLOB 'git:*#HEAD/*')
       AND version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)
     ORDER BY id`,
  );
  const selectVersions = db.prepare(
    `SELECT item, version, ingested_at, hash FROM knowledge_items WHERE id = ? ORDER BY version`,
  );
  // The index's statements, prepared on first use: only product knowledge's
  // utility processes open the index (`openKnowledgeIndex`).
  let prepared: IndexStatements | null = null;
  const onIndex = () => {
    if (!index) throw new Error('The knowledge index isn’t open here.');
    prepared ??= indexStatements(index);
    return prepared;
  };

  const toRun = (row: RunRow): KnowledgeRun => ({
    id: row.id,
    logHash: row.log_hash,
    extractorsHash: row.extractors_hash,
    knowledgeHash: row.knowledge_hash,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    counts: JSON.parse(row.counts) as KnowledgeRun['counts'],
  });

  const parseItems = (rows: unknown[]) =>
    rowsOf<{ item: string }>(rows as never).map(
      (row) => JSON.parse(row.item) as SourceItem,
    );

  return {
    appendItems(items, ingestedAt) {
      return transaction(db, () => {
        let appended = 0;
        for (const item of items) {
          const hash = itemHash(item);
          const latest = latestHash.get(item.id) as
            | { version: number; hash: string }
            | undefined;
          if (latest?.hash === hash) continue;
          insertItem.run(
            item.id,
            (latest?.version ?? 0) + 1,
            item.source,
            item.kind,
            item.occurredAt,
            ingestedAt,
            hash,
            JSON.stringify(item),
          );
          dropOlder.run(item.id, (latest?.version ?? 0) + 1);
          appended++;
        }
        return appended;
      });
    },

    latestItems: () => parseItems(selectLatest.all()),

    projectedItems: () => parseItems(selectProjected.all()),

    logHash() {
      return logHash(
        rowsOf<{ id: string; hash: string }>(selectLatestHashes.all()),
      );
    },

    logStamp: () => (selectStamp.get() as { stamp: number }).stamp,

    latestItemsOfKind(kinds) {
      if (!kinds.length) return [];
      const marks = kinds.map(() => '?').join(', ');
      return parseItems(
        db
          .prepare(
            `SELECT item FROM knowledge_items AS one
             WHERE kind IN (${marks})
               AND version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)
             ORDER BY id`,
          )
          .all(...kinds),
      );
    },

    searchPassages(match, limit, kinds, itemIds) {
      const s = onIndex();
      return rowsOf<{ passage_id: string }>(
        itemIds
          ? s.selectSearchOfItems.all(
              match,
              JSON.stringify(kinds ?? ['doc']),
              JSON.stringify(itemIds),
              limit,
            )
          : kinds
            ? s.selectSearchOfKinds.all(match, JSON.stringify(kinds), limit)
            : s.selectSearch.all(match, limit),
      ).map((row) => row.passage_id);
    },

    itemVersions(id) {
      return rowsOf<{
        item: string;
        version: number;
        ingested_at: number;
        hash: string;
      }>(selectVersions.all(id)).map((row) => ({
        item: JSON.parse(row.item) as SourceItem,
        version: row.version,
        ingestedAt: row.ingested_at,
        hash: row.hash,
      }));
    },

    // Only what changed is written: a run rewriting every passage wrote
    // ~200 MB to the WAL each time, for the few passages a sync changes.
    // A passage's search row shares its rowid, so either goes in one step.
    writeProjection(set, run) {
      const s = onIndex();
      const written = transaction(s.index, () => {
        const stored = new Map(
          rowsOf<{ rowid: number; id: string; passage: string }>(
            s.selectStoredPassages.all(),
          ).map((row) => [row.id, row]),
        );
        const remove = (rowid: number) => {
          s.deletePassage.run(rowid);
          s.deleteSearch.run(rowid);
        };
        for (const passage of set.passages) {
          const json = JSON.stringify(passage);
          const old = stored.get(passage.id);
          stored.delete(passage.id);
          if (old?.passage === json) continue;
          if (old) remove(old.rowid);
          const { lastInsertRowid } = s.insertPassage.run(
            passage.id,
            passage.itemId,
            passage.kind,
            passage.writtenAt,
            json,
          );
          s.insertSearch.run(
            lastInsertRowid,
            passage.id,
            passage.text,
            passage.headingPath.join(' › '),
          );
        }
        for (const gone of stored.values()) remove(gone.rowid);
        const counts = { passages: set.passages.length };
        const { lastInsertRowid } = s.insertRun.run(
          run.logHash,
          run.extractorsHash,
          run.knowledgeHash,
          run.startedAt,
          run.finishedAt,
          JSON.stringify(counts),
        );
        // Only the latest run is read (`lastRun`): earlier ones go, after
        // it's written, so ids keep growing (readers cache by run id).
        s.index
          .prepare('DELETE FROM knowledge_runs WHERE id < ?')
          .run(lastInsertRowid);
        return { ...run, id: Number(lastInsertRowid), counts };
      });
      checkpoint(s.index);
      return written;
    },

    lastRun() {
      const row = onIndex().selectLastRun.get() as RunRow | undefined;
      return row && toRun(row);
    },

    readProjection() {
      return {
        passages: rowsOf<{ passage: string }>(
          onIndex().selectAllPassages.all(),
        ).map((row) => JSON.parse(row.passage) as Passage),
      };
    },

    passagesByIds(ids) {
      if (!ids.length) return [];
      const byId = new Map(
        rowsOf<{ id: string; passage: string }>(
          onIndex().selectPassages.all(JSON.stringify(ids)),
        ).map((row) => [row.id, JSON.parse(row.passage) as Passage]),
      );
      return ids.flatMap((id) => byId.get(id) ?? []);
    },
  };
}
