import {
  correctionsHash,
  knowledgeHash,
  project,
  projectionInputs,
} from '../../shared/knowledge/project';
import type { Extractors } from '../../shared/knowledge/types';
import type { KnowledgeRepository, KnowledgeRun } from '../db/knowledge';
import type { KnowledgeProjector } from './projector';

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

export interface BackgroundIndexer {
  /**
   * As `KnowledgeIndexer.run`, with the projection in a utility process.
   * One run at a time: asked again while running, it runs once more after
   * (the log or corrections may have moved), and both callers get that run.
   */
  run(): Promise<{ run: KnowledgeRun; rebuilt: boolean }>;
}

/**
 * The app's indexer (features/knowledge.ts): whether the projection is
 * current is decided in main from stored hashes, without reading the log;
 * only a rebuild reads the items and sends them to the projector.
 */
export function createBackgroundIndexer({
  repository,
  projector,
  now,
}: {
  repository: KnowledgeRepository;
  projector: KnowledgeProjector;
  now: () => number;
}): BackgroundIndexer {
  let extractors: Promise<string> | null = null;
  const once = async () => {
    const startedAt = now();
    // The extractors don't change while the app runs.
    extractors ??= projector.versions().catch((error: unknown) => {
      extractors = null;
      throw error;
    });
    const corrections = repository.corrections();
    const inputs = {
      logHash: repository.logHash(),
      extractorsHash: await extractors,
      correctionsHash: correctionsHash(corrections),
    };
    const last = repository.lastRun();
    if (
      last &&
      last.logHash === inputs.logHash &&
      last.extractorsHash === inputs.extractorsHash &&
      last.correctionsHash === inputs.correctionsHash
    ) {
      return { run: last, rebuilt: false };
    }
    const set = await projector.project(repository.latestItems(), corrections);
    const run = repository.writeProjection(set, {
      ...inputs,
      knowledgeHash: knowledgeHash(set),
      startedAt,
      finishedAt: now(),
    });
    return { run, rebuilt: true };
  };

  let running: ReturnType<typeof once> | null = null;
  let again: ReturnType<typeof once> | null = null;
  const run = (): ReturnType<typeof once> => {
    if (!running) {
      running = once().finally(() => {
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
