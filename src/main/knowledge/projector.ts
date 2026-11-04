// Runs projections in product knowledge's utility process (worker.ts). The
// process starts on the first request and goes once it has been idle a
// minute: indexing is occasional, and a projection holds a lot in memory.
// Electron-free: `fork` is handed in (features/knowledge.ts forks
// .vite/build/knowledge-worker.cjs), so tests can fake it.

import type {
  Correction,
  KnowledgeSet,
  SourceItem,
} from '../../shared/knowledge/types';
import type { FromKnowledgeWorker, ToKnowledgeWorker } from './protocol';

/** What projections need of a utility process. */
export interface WorkerProcess {
  postMessage(message: ToKnowledgeWorker): void;
  on(event: 'message', listener: (message: FromKnowledgeWorker) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  kill(): boolean;
}

export interface KnowledgeProjector {
  /** The extractors' ids and versions, hashed (`extractorsHash`). */
  versions(): Promise<string>;
  project(
    items: SourceItem[],
    corrections: Correction[],
  ): Promise<KnowledgeSet>;
  /** Ends the process, failing what's waiting. */
  stop(): void;
}

const IDLE_MS = 60_000;

export function createWorkerProjector(
  fork: () => WorkerProcess,
  idleMs = IDLE_MS,
): KnowledgeProjector {
  let child: WorkerProcess | null = null;
  let next = 0;
  let idle: ReturnType<typeof setTimeout> | null = null;
  const waiting = new Map<
    number,
    {
      resolve: (message: FromKnowledgeWorker) => void;
      reject: (error: Error) => void;
    }
  >();

  const failAll = (message: string) => {
    for (const { reject } of waiting.values()) reject(new Error(message));
    waiting.clear();
  };

  const stop = () => {
    if (idle) clearTimeout(idle);
    idle = null;
    const current = child;
    child = null;
    current?.kill();
    failAll('Indexing stopped');
  };

  const started = () => {
    if (child) return child;
    const forked = fork();
    forked.on('message', (message) => {
      const entry = waiting.get(message.id);
      if (!entry) return;
      waiting.delete(message.id);
      if (message.type === 'failed') entry.reject(new Error(message.message));
      else entry.resolve(message);
      if (waiting.size === 0) {
        idle = setTimeout(stop, idleMs);
      }
    });
    forked.on('exit', (code) => {
      if (child !== forked) return;
      child = null;
      failAll(`Indexing stopped unexpectedly (exit ${code})`);
    });
    child = forked;
    return forked;
  };

  const ask = <T extends FromKnowledgeWorker['type']>(
    message: ToKnowledgeWorker,
  ) => {
    if (idle) clearTimeout(idle);
    idle = null;
    return new Promise<Extract<FromKnowledgeWorker, { type: T }>>(
      (resolve, reject) => {
        waiting.set(message.id, {
          resolve: (answer) =>
            resolve(answer as Extract<FromKnowledgeWorker, { type: T }>),
          reject,
        });
        started().postMessage(message);
      },
    );
  };

  return {
    versions: () =>
      ask<'versions'>({ type: 'versions', id: ++next }).then(
        (answer) => answer.extractorsHash,
      ),
    project: (items, corrections) =>
      ask<'done'>({ type: 'project', id: ++next, items, corrections }).then(
        (answer) => answer.set,
      ),
    stop,
  };
}
