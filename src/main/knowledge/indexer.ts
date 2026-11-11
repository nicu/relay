import {
  extractorsHash,
  knowledgeHash,
  project,
} from '../../shared/knowledge/project';
import type { Extractors } from '../../shared/knowledge/types';
import type { KnowledgeRepository, KnowledgeRun } from '../db/knowledge';

/** What a rebuild is doing, and how much of it is done. */
export interface ProjectionProgress {
  label: string;
  done: number;
  total: number;
}

export interface IndexResult {
  run: KnowledgeRun;
  rebuilt: boolean;
}

export interface KnowledgeIndexer {
  /**
   * Rebuilds the index from the log and the extractors, unless the last
   * run was made from the same two: then it's current, and nothing is
   * written.
   */
  run(): IndexResult;
}

/**
 * The index run (docs/plans/product-knowledge.md §3). Runs without
 * Electron: sources append to the log, then anything (a sync, a command,
 * a test) calls `run`. In the app it runs in product knowledge's utility
 * process (worker.ts), which owns the index. Whether the index is current
 * is decided from stored hashes, without reading the log; only a rebuild
 * reads the items it splits into passages.
 */
export function createKnowledgeIndexer({
  repository,
  extractors,
  now,
  onProgress,
}: {
  repository: KnowledgeRepository;
  extractors: Extractors;
  now: () => number;
  /** How far a rebuild is: a large log takes minutes. */
  onProgress?: (progress: ProjectionProgress) => void;
}): KnowledgeIndexer {
  return {
    run() {
      const startedAt = now();
      const inputs = {
        logHash: repository.logHash(),
        extractorsHash: extractorsHash(extractors),
      };
      const last = repository.lastRun();
      if (
        last &&
        last.logHash === inputs.logHash &&
        last.extractorsHash === inputs.extractorsHash
      ) {
        return { run: last, rebuilt: false };
      }
      onProgress?.({ label: 'Loading what was read', done: 0, total: 0 });
      const set = project(repository.projectedItems(), extractors, onProgress);
      onProgress?.({ label: 'Saving the index', done: 0, total: 0 });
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

export interface BackgroundIndexer<R = IndexResult> {
  /**
   * Runs `index` (the utility process's run). One at a time: asked again
   * while running, it runs once more after (the log or corrections may
   * have moved), and both callers get that run.
   */
  run(): Promise<R>;
}

/** The app's indexer (features/knowledge.ts, and the code index's), over a utility process. */
export function createBackgroundIndexer<R = IndexResult>(
  index: () => Promise<R>,
): BackgroundIndexer<R> {
  let running: Promise<R> | null = null;
  let again: Promise<R> | null = null;
  const run = (): Promise<R> => {
    if (!running) {
      running = index().finally(() => {
        running = null;
      });
      return running;
    }
    again ??= running
      .catch(() => undefined)
      .then(() => {
        again = null;
        return run();
      });
    return again;
  };
  return { run };
}
