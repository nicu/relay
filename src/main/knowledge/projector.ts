// Calls into one of product knowledge's utility processes (worker.ts). The
// process starts on the first request and goes once it has been idle a
// while: it holds a lot in memory. Electron-free: `fork` is handed in
// (features/knowledge.ts forks .vite/build/knowledge-worker.cjs), so tests
// can fake it.

import type { ProjectionProgress } from './indexer';
import type {
  FromKnowledgeWorker,
  KnowledgeCall,
  KnowledgeFiles,
  ToKnowledgeWorker,
} from './protocol';

/** What calls need of a utility process. */
export interface WorkerProcess {
  postMessage(message: ToKnowledgeWorker): void;
  on(event: 'message', listener: (message: FromKnowledgeWorker) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  kill(): boolean;
}

export interface KnowledgeWorker {
  /** Runs one call in the process; its answer, or why it failed. */
  call(
    files: KnowledgeFiles,
    call: KnowledgeCall,
    onProgress?: (progress: ProjectionProgress) => void,
  ): Promise<unknown>;
  /**
   * Ends the process, failing what's waiting; settles once it has exited
   * (its files closed), or after a few seconds regardless.
   */
  stop(): Promise<void>;
}

/**
 * What a call fails with when the process was stopped on purpose (its
 * account closing, Remove all data): nothing went wrong, so it's no error.
 */
export class KnowledgeStopped extends Error {
  constructor() {
    super('Product knowledge stopped');
    this.name = 'KnowledgeStopped';
  }
}

const IDLE_MS = 60_000;
/** Longest `stop` waits for the process to exit. */
const EXIT_MS = 5_000;

export function createKnowledgeWorker(
  fork: () => WorkerProcess,
  idleMs = IDLE_MS,
): KnowledgeWorker {
  let child: WorkerProcess | null = null;
  let next = 0;
  let idle: ReturnType<typeof setTimeout> | null = null;
  const waiting = new Map<
    number,
    {
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
      onProgress?: (progress: ProjectionProgress) => void;
    }
  >();

  const failAll = (message: string | Error) => {
    for (const { reject } of waiting.values())
      reject(typeof message === 'string' ? new Error(message) : message);
    waiting.clear();
  };

  // Settles when the running process exits.
  let exited: Promise<void> = Promise.resolve();

  const stop = () => {
    if (idle) clearTimeout(idle);
    idle = null;
    const current = child;
    child = null;
    let late: ReturnType<typeof setTimeout> | undefined;
    const gone = current
      ? Promise.race([
          exited,
          new Promise<void>((resolve) => {
            late = setTimeout(resolve, EXIT_MS);
          }),
        ]).finally(() => clearTimeout(late))
      : Promise.resolve();
    current?.kill();
    failAll(new KnowledgeStopped());
    return gone;
  };

  const started = () => {
    if (child) return child;
    const forked = fork();
    exited = new Promise((resolve) => forked.on('exit', () => resolve()));
    forked.on('message', (message) => {
      const entry = waiting.get(message.id);
      if (!entry) return;
      if (message.type === 'progress') {
        const { label, done, total } = message;
        entry.onProgress?.({ label, done, total });
        return;
      }
      waiting.delete(message.id);
      if (message.type === 'failed') entry.reject(new Error(message.message));
      else entry.resolve(message.value);
      if (waiting.size === 0) {
        idle = setTimeout(stop, idleMs);
      }
    });
    forked.on('exit', (code) => {
      if (child !== forked) return;
      child = null;
      failAll(`Product knowledge stopped unexpectedly (exit ${code})`);
    });
    child = forked;
    return forked;
  };

  return {
    call(files, call, onProgress) {
      if (idle) clearTimeout(idle);
      idle = null;
      return new Promise((resolve, reject) => {
        const id = ++next;
        waiting.set(id, { resolve, reject, onProgress });
        started().postMessage({ id, files, call });
      });
    },
    stop,
  };
}
