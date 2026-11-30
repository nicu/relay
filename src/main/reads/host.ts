// Runs the read worker (worker.ts) for main. Electron-free: `fork` is handed
// in (features/read-worker.ts forks .vite/build/read-worker.cjs), so tests
// fake it. The worker starts with the app and stays; if it exits, windows
// read from main until it's back (`onLost`, then `onReady` to hand them new
// ports), and after too many exits in a row it stays down.

import {
  mainEnd,
  processPort,
  type Listeners,
  type MainChannel,
} from '../core/channel';
import { READ_CHANNEL } from './protocol';
import type { ReadContext } from './registry';

/** What the worker tells main. */
export type ReadWorkerHeard = Listeners<
  NonNullable<(typeof READ_CHANNEL)['sides']>['process']
>;

/** What main needs of the utility process. */
export interface ReadProcess {
  postMessage(message: unknown, transfer?: never[]): void;
  on(event: 'message', listener: (message: unknown) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  kill(): boolean;
}

interface ReadWorkerDeps {
  fork: () => ReadProcess;
  /** The app's database, opened and migrated by main. */
  file: string;
  context: ReadContext;
  /** What the worker tells (a topic read, a read's time, a read failed). */
  heard: ReadWorkerHeard;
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
  heard,
  onReady,
  onLost,
  later = (work, ms) => setTimeout(work, ms),
  now = Date.now,
}: ReadWorkerDeps) {
  let child: {
    process: ReadProcess;
    channel: MainChannel<typeof READ_CHANNEL>;
  } | null = null;
  let context = initial;
  let stopped = false;
  let exits: number[] = [];

  const start = () => {
    if (stopped || child) return;
    const process = fork();
    const channel = mainEnd(READ_CHANNEL, processPort(process), {}, heard);
    const started = { process, channel };
    child = started;
    process.on('exit', (code) => {
      channel.close(`Relay’s data process stopped (exit ${code})`);
      if (child !== started) return;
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
    channel.tell('open', { file, context });
    onReady();
  };

  return {
    start,
    /** Whether windows can be handed ports now. */
    running: () => child !== null,
    /** Hands the worker one end of a window's channel. */
    connect(window: number, port: unknown) {
      child?.channel.tell('port', { window }, [port]);
    },
    setContext(next: ReadContext) {
      context = next;
      child?.channel.tell('context', { context });
    },
    stop() {
      stopped = true;
      child?.process.kill();
      child?.channel.close('Relay’s data process stopped');
      child = null;
    },
  };
}

export type ReadWorker = ReturnType<typeof createReadWorker>;
