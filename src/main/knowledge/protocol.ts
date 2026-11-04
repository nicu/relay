// Messages between main (projector.ts) and product knowledge's utility
// process (worker.ts). Main sends `project` with the log's latest items and
// the corrections; the worker loads the extractors once, runs the pure
// projection and answers `done` with the set, or `failed` in words.

import type {
  Correction,
  KnowledgeSet,
  SourceItem,
} from '../../shared/knowledge/types';

export type ToKnowledgeWorker =
  /** The extractors' ids and versions, hashed: whether a projection is current. */
  | { type: 'versions'; id: number }
  | {
      type: 'project';
      id: number;
      items: SourceItem[];
      corrections: Correction[];
    };

export type FromKnowledgeWorker =
  | { type: 'versions'; id: number; extractorsHash: string }
  | { type: 'done'; id: number; set: KnowledgeSet }
  | { type: 'failed'; id: number; message: string };
