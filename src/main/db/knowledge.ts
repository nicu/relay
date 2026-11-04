import { conceptKey } from '../../shared/knowledge/concepts';
import { itemHash, logHash } from '../../shared/knowledge/project';
import type {
  Correction,
  ItemKind,
  KnowledgeSet,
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
 * Product knowledge's storage (docs/plans/product-knowledge.md §7): the
 * append-only log of source items, the user's corrections, and the
 * projection an index run writes whole.
 */
export interface KnowledgeRepository {
  /**
   * Appends each item whose content differs from its latest version (a new
   * item is version 1). Returns how many were appended.
   */
  appendItems(items: readonly SourceItem[], ingestedAt: number): number;
  /** The latest version of every item. */
  latestItems(): SourceItem[];
  /** The log's hash (`logHash`), from stored hashes: no item is read. */
  logHash(): string;
  /** Every version of one item, oldest first. */
  itemVersions(id: string): ItemVersion[];
  /** The latest version of every item of these kinds, by id. */
  latestItemsOfKind(kinds: readonly ItemKind[]): SourceItem[];
  /** The ids and times of every item of a kind, without their content (files are large). */
  itemStamps(kind: ItemKind): { id: string; occurredAt: number }[];
  /**
   * Passages matching an FTS5 expression (`searchExpression`), best first by
   * BM25, ties by id.
   */
  searchPassages(match: string, limit: number): string[];
  addCorrection(correction: Correction): void;
  /** Takes a correction back (its undo). */
  removeCorrection(id: string): void;
  corrections(): Correction[];
  /** Replaces the projection with `set`, and records the run. */
  writeProjection(
    set: KnowledgeSet,
    run: Omit<KnowledgeRun, 'id' | 'counts'>,
  ): KnowledgeRun;
  lastRun(): KnowledgeRun | undefined;
  /** The projection as stored, in the same order `project` gives it. */
  readProjection(): KnowledgeSet;
}

interface RunRow {
  id: number;
  log_hash: string;
  extractors_hash: string;
  corrections_hash: string;
  knowledge_hash: string;
  started_at: number;
  finished_at: number;
  counts: string;
}

const PROJECTION_TABLES = [
  'knowledge_concepts',
  'knowledge_concept_terms',
  'knowledge_passages',
  'knowledge_passage_search',
  'knowledge_mentions',
  'knowledge_statements',
  'knowledge_statement_concepts',
  'knowledge_code',
  'knowledge_code_concepts',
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

export function createKnowledgeRepository(db: Database): KnowledgeRepository {
  const selectLatestHashes = db.prepare(
    `SELECT id, hash FROM knowledge_items AS one
     WHERE version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)`,
  );
  const latestHash = db.prepare(
    `SELECT version, hash FROM knowledge_items WHERE id = ? ORDER BY version DESC LIMIT 1`,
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
  const selectStamps = db.prepare(
    `SELECT id, occurred_at FROM knowledge_items AS one
     WHERE kind = ? AND version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)
     ORDER BY id`,
  );
  const selectSearch = db.prepare(
    `SELECT passage_id FROM knowledge_passage_search
     WHERE knowledge_passage_search MATCH ?
     ORDER BY bm25(knowledge_passage_search), passage_id
     LIMIT ?`,
  );
  const selectVersions = db.prepare(
    `SELECT item, version, ingested_at, hash FROM knowledge_items WHERE id = ? ORDER BY version`,
  );
  const insertCorrection = db.prepare(
    `INSERT INTO knowledge_corrections (id, at, by, body) VALUES (?, ?, ?, ?)`,
  );
  const deleteCorrection = db.prepare(
    `DELETE FROM knowledge_corrections WHERE id = ?`,
  );
  const selectCorrections = db.prepare(
    `SELECT id, at, by, body FROM knowledge_corrections ORDER BY at, id`,
  );
  const insertConcept = db.prepare(
    `INSERT INTO knowledge_concepts (id, name, state, concept) VALUES (?, ?, ?, ?)`,
  );
  const insertTerm = db.prepare(
    `INSERT OR IGNORE INTO knowledge_concept_terms (term, concept_id) VALUES (?, ?)`,
  );
  const insertPassage = db.prepare(
    `INSERT INTO knowledge_passages (id, item_id, kind, written_at, passage) VALUES (?, ?, ?, ?, ?)`,
  );
  const insertSearch = db.prepare(
    `INSERT INTO knowledge_passage_search (passage_id, text, heading) VALUES (?, ?, ?)`,
  );
  const insertMention = db.prepare(
    `INSERT INTO knowledge_mentions (passage_id, concept_id, start, end) VALUES (?, ?, ?, ?)`,
  );
  const insertStatement = db.prepare(
    `INSERT INTO knowledge_statements (id, passage_id, statement) VALUES (?, ?, ?)`,
  );
  const insertStatementConcept = db.prepare(
    `INSERT OR IGNORE INTO knowledge_statement_concepts (statement_id, concept_id, role) VALUES (?, ?, ?)`,
  );
  const insertCode = db.prepare(
    `INSERT INTO knowledge_code (id, item_id, repo, rev, path, kind, evidence) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertCodeConcept = db.prepare(
    `INSERT INTO knowledge_code_concepts (code_id, concept_id) VALUES (?, ?)`,
  );
  const insertRun = db.prepare(
    `INSERT INTO knowledge_runs
       (log_hash, extractors_hash, corrections_hash, knowledge_hash, started_at, finished_at, counts)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectLastRun = db.prepare(
    `SELECT * FROM knowledge_runs ORDER BY id DESC LIMIT 1`,
  );

  const toRun = (row: RunRow): KnowledgeRun => ({
    id: row.id,
    logHash: row.log_hash,
    extractorsHash: row.extractors_hash,
    correctionsHash: row.corrections_hash,
    knowledgeHash: row.knowledge_hash,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    counts: JSON.parse(row.counts) as KnowledgeRun['counts'],
  });

  // Rows are written in the projection's order, and read back by rowid, so
  // a stored set reads back exactly as it was made.
  const readJson = <T>(table: string, column: string) =>
    rowsOf<Record<string, string>>(
      db.prepare(`SELECT ${column} FROM ${table} ORDER BY rowid`).all(),
    ).map((row) => JSON.parse(row[column]) as T);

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
          appended++;
        }
        return appended;
      });
    },

    latestItems() {
      return rowsOf<{ item: string }>(selectLatest.all()).map(
        (row) => JSON.parse(row.item) as SourceItem,
      );
    },

    logHash() {
      return logHash(
        rowsOf<{ id: string; hash: string }>(selectLatestHashes.all()),
      );
    },

    latestItemsOfKind(kinds) {
      if (!kinds.length) return [];
      const marks = kinds.map(() => '?').join(', ');
      return rowsOf<{ item: string }>(
        db
          .prepare(
            `SELECT item FROM knowledge_items AS one
             WHERE kind IN (${marks})
               AND version = (SELECT MAX(version) FROM knowledge_items WHERE id = one.id)
             ORDER BY id`,
          )
          .all(...kinds),
      ).map((row) => JSON.parse(row.item) as SourceItem);
    },

    itemStamps(kind) {
      return rowsOf<{ id: string; occurred_at: number }>(
        selectStamps.all(kind),
      ).map((row) => ({ id: row.id, occurredAt: row.occurred_at }));
    },

    searchPassages(match, limit) {
      return rowsOf<{ passage_id: string }>(selectSearch.all(match, limit)).map(
        (row) => row.passage_id,
      );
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

    addCorrection(correction) {
      insertCorrection.run(
        correction.id,
        correction.at,
        correction.by,
        JSON.stringify(correction.body),
      );
    },

    removeCorrection(id) {
      deleteCorrection.run(id);
    },

    corrections() {
      return rowsOf<{ id: string; at: number; by: string; body: string }>(
        selectCorrections.all(),
      ).map((row) => ({
        id: row.id,
        at: row.at,
        by: row.by,
        body: JSON.parse(row.body) as Correction['body'],
      }));
    },

    writeProjection(set, run) {
      return transaction(db, () => {
        for (const table of PROJECTION_TABLES) db.exec(`DELETE FROM ${table}`);
        for (const concept of set.concepts) {
          insertConcept.run(
            concept.id,
            concept.name,
            concept.state,
            JSON.stringify(concept),
          );
          for (const term of [concept.name, ...concept.aliases]) {
            insertTerm.run(conceptKey(term), concept.id);
          }
        }
        for (const passage of set.passages) {
          insertPassage.run(
            passage.id,
            passage.itemId,
            passage.kind,
            passage.writtenAt,
            JSON.stringify(passage),
          );
          insertSearch.run(
            passage.id,
            passage.text,
            passage.headingPath.join(' › '),
          );
        }
        for (const mention of set.mentions) {
          insertMention.run(
            mention.passageId,
            mention.conceptId,
            mention.start,
            mention.end,
          );
        }
        for (const statement of set.statements) {
          insertStatement.run(
            statement.id,
            statement.passageId,
            JSON.stringify(statement),
          );
          for (const concept of statement.concepts) {
            insertStatementConcept.run(
              statement.id,
              concept.conceptId,
              concept.role,
            );
          }
        }
        for (const code of set.code) {
          insertCode.run(
            code.id,
            code.itemId,
            code.repo,
            code.rev,
            code.path,
            code.kind,
            JSON.stringify(code),
          );
          for (const conceptId of code.conceptIds)
            insertCodeConcept.run(code.id, conceptId);
        }
        const counts = {
          concepts: set.concepts.length,
          passages: set.passages.length,
          mentions: set.mentions.length,
          statements: set.statements.length,
          code: set.code.length,
        };
        const { lastInsertRowid } = insertRun.run(
          run.logHash,
          run.extractorsHash,
          run.correctionsHash,
          run.knowledgeHash,
          run.startedAt,
          run.finishedAt,
          JSON.stringify(counts),
        );
        return { ...run, id: Number(lastInsertRowid), counts };
      });
    },

    lastRun() {
      const row = selectLastRun.get() as RunRow | undefined;
      return row && toRun(row);
    },

    readProjection() {
      const mentions = rowsOf<{
        passage_id: string;
        concept_id: string;
        start: number;
        end: number;
      }>(
        db
          .prepare(
            `SELECT passage_id, concept_id, start, end FROM knowledge_mentions ORDER BY rowid`,
          )
          .all(),
      ).map((row) => ({
        passageId: row.passage_id,
        conceptId: row.concept_id,
        start: row.start,
        end: row.end,
      }));
      return {
        concepts: readJson('knowledge_concepts', 'concept'),
        passages: readJson('knowledge_passages', 'passage'),
        mentions,
        statements: readJson('knowledge_statements', 'statement'),
        code: readJson('knowledge_code', 'evidence'),
      };
    },
  };
}
