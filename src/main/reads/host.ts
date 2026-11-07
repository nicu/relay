// Runs the read worker (worker.ts) for main. Electron-free: `fork` is handed
// in (features/read-worker.ts forks .vite/build/read-worker.cjs), so tests
// fake it. The worker starts with the app and stays; if it exits, windows
// read from main until it's back (`onLost`, then `onReady` to hand them new
// ports), and after too many exits in a row it stays down.

import type { FromReadWorker, ToReadWorker } from './protocol';
import type { ReadContext } from './registry';

/** What main needs of the utility process. */
export interface ReadProcess {
  postMessage(message: ToReadWorker, transfer?: unknown[]): void;
  on(event: 'message', listener: (message: FromReadWorker) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  kill(): boolean;
}

interface ReadWorkerDeps {
  fork: () => ReadProcess;
  /** The app's database, opened and migrated by main. */
  file: string;
  context: ReadContext;
  /** A message from the worker (a topic read, a read's time). */
  onMessage: (message: FromReadWorker) => void;
  /** It's running: hand every window a port. */
  onReady: () => void;
  /**
   * It exited: windows read from main meanwhile. `gaveUp`: it exited too
   * often to start again; main answers every read from now on.
   */
  onLost: (code: number, gaveUp: boolean) => void;
  /** `setTimeout` (a test runs them by hand). */
  later?: (work: () => void, ms: number) => unknown;
  now?: () => number;
}

/** Exits within this long count as in a row. */
const CRASH_WINDOW = 60_000;
/** Exits in a row before it stays down: main answers every read. */
const MAX_EXITS = 3;
const RESTART_AFTER = 1_000;

export function createReadWorker({
  fork,
  file,
  context: initial,
  onMessage,
  onReady,
  onLost,
  later = (work, ms) => setTimeout(work, ms),
  now = Date.now,
}: ReadWorkerDeps) {
  let child: ReadProcess | null = null;
  let context = initial;
  let stopped = false;
  let exits: number[] = [];

  const start = () => {
    if (stopped || child) return;
    const process = fork();
    child = process;
    process.on('message', onMessage);
    process.on('exit', (code) => {
      if (child !== process) return;
      child = null;
      if (stopped) {
        onLost(code, false);
        return;
      }
      exits = [...exits.filter((at) => now() - at < CRASH_WINDOW), now()];
      const gaveUp = exits.length >= MAX_EXITS;
      onLost(code, gaveUp);
      if (!gaveUp) later(start, RESTART_AFTER);
    });
    process.postMessage({ type: 'open', file, context });
    onReady();
  };

  return {
    start,
    /** Whether windows can be handed ports now. */
    running: () => child !== null,
    /** Hands the worker one end of a window's channel. */
    connect(window: number, port: unknown) {
      child?.postMessage({ type: 'port', window }, [port]);
    },
    setContext(next: ReadContext) {
      context = next;
      child?.postMessage({ type: 'context', context });
    },
    stop() {
      stopped = true;
      child?.kill();
      child = null;
    },
  };
}

export type ReadWorker = ReturnType<typeof createReadWorker>;
