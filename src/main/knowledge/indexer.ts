import {
  knowledgeHash,
  project,
  projectionInputs,
} from '../../shared/knowledge/project';
import type { Extractors } from '../../shared/knowledge/types';
import type { KnowledgeRepository, KnowledgeRun } from '../db/knowledge';

export interface KnowledgeIndexer {
  /**
   * Rebuilds the projection from the log, the extractors and the
   * corrections, unless the last run was made from the same three:
   * then it's current, and nothing is written.
   */
  run(): { run: KnowledgeRun; rebuilt: boolean };
}

/**
 * The index run (docs/plans/product-knowledge.md §7). Runs without
 * Electron: sources append to the log, then anything (a sync, a
 * correction, a command, a test) calls `run`.
 */
export function createKnowledgeIndexer({
  repository,
  extractors,
  now,
}: {
  repository: KnowledgeRepository;
  extractors: Extractors;
  now: () => number;
}): KnowledgeIndexer {
  return {
    run() {
      const startedAt = now();
      const items = repository.latestItems();
      const corrections = repository.corrections();
      const inputs = projectionInputs(items, extractors, corrections);
      const last = repository.lastRun();
      if (
        last &&
        last.logHash === inputs.logHash &&
        last.extractorsHash === inputs.extractorsHash &&
        last.correctionsHash === inputs.correctionsHash
      ) {
        return { run: last, rebuilt: false };
      }
      const set = project(items, extractors, corrections);
      const run = repository.writeProjection(set, {
        ...inputs,
        knowledgeHash: knowledgeHash(set),
        startedAt,
        finishedAt: now(),
      });
      return { run, rebuilt: true };
    },
  };
}
