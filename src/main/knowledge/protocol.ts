// Messages between main (projector.ts) and product knowledge's utility
// processes (worker.ts). Each request names the files to open, the app's
// database (the log and corrections) and the index, and one call: `index`
// rebuilds the index if it's stale, `lastRun` says what the last run made,
// `query` answers a knowledge query. Answers are `done` with the call's
// value, `progress` while indexing, or `failed` in words.

import type { KnowledgeQueryName } from '../data/knowledge-queries';
import type { OffMainContext, OffMainRead } from './reads';

/** The files a worker opens: the app's database and the index beside it. */
export interface KnowledgeFiles {
  log: string;
  index: string;
  /**
   * Search by meaning (docs/plans/hybrid-search.md): the embeddings cache
   * beside them, and the embedding model's checked file when it's on this
   * computer (else search is by words alone).
   */
  embeddings?: string;
  embedder?: { id: string; file: string } | null;
}

export type KnowledgeCall =
  | { kind: 'index' }
  | { kind: 'lastRun' }
  /** Embeds the passages the cache has no vector for (`EmbedResult`). */
  | { kind: 'embed' }
  /** Drops every vector: search's model was removed. */
  | { kind: 'forgetVectors' }
  | { kind: 'query'; query: KnowledgeQueryName; params: unknown }
  /**
   * A read moved off main's thread (`reads.ts`: Triage's suggestions, the
   * handover), with what only main knows.
   */
  | {
      kind: 'read';
      read: OffMainRead;
      params: unknown;
      context: OffMainContext;
    };

export interface ToKnowledgeWorker {
  id: number;
  files: KnowledgeFiles;
  call: KnowledgeCall;
}

export type FromKnowledgeWorker =
  | { type: 'done'; id: number; value: unknown }
  /** How far an index run is: what it's doing, and how much of it is done. */
  | {
      type: 'progress';
      id: number;
      label: string;
      done: number;
      total: number;
    }
  | { type: 'failed'; id: number; message: string };
