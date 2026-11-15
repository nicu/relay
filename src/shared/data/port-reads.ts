// A window's reads (the preload's `data.read`, docs/data-layer.md › Read
// worker): the queries the data process serves go on the port main hands
// the page; every other read goes to main. A page asks for its port as it
// starts (`askPort`) and holds the worker's queries until it comes, so its
// first reads don't run on main's thread; without one by `waitMs`, or once
// the process stops, they go to main. A read waiting when the process stops
// is asked of main instead.
// Electron-free: the preload hands in its IPC, so tests fake it.

import { isWorkerQuery, type PortAnswer, type PortRead } from './read-worker';

/** What reads need of a port (a DOM MessagePort). */
export interface ReadPort {
  postMessage(message: PortRead): void;
  onmessage: ((event: { data: PortAnswer }) => void) | null;
  start(): void;
  close(): void;
}

interface PortReadsDeps {
  /** `data:read` to main. */
  viaMain: (
    query: string,
    params: unknown,
    options: unknown,
  ) => Promise<unknown>;
  /** Main handed this page a port (again, after the process restarted). */
  onPort: (listener: (port: ReadPort | undefined) => void) => void;
  /** The process stopped. */
  onLost: (listener: () => void) => void;
  /** Asks main for this page's port; without it, main's until one comes. */
  askPort?: () => void;
  /** How long the worker's queries wait for the asked port (ms). */
  waitMs?: number;
  later?: (work: () => void, ms: number) => unknown;
}

const WAIT_FOR_PORT_MS = 3_000;

export function createPortReads({
  viaMain,
  onPort,
  onLost,
  askPort,
  waitMs = WAIT_FOR_PORT_MS,
  later = (work, ms) => setTimeout(work, ms),
}: PortReadsDeps) {
  let port: ReadPort | null = null;
  // Waiting for the asked port: the worker's queries are held, not sent to main.
  let asking = false;
  let next = 0;
  const waiting = new Map<
    number,
    {
      read: PortRead;
      /** Sent on a port; else held for the asked one. */
      sent: boolean;
      resolve: (value: unknown) => void;
      reject: (error: Error) => void;
    }
  >();
  const toMain = () => {
    for (const { read, resolve, reject } of waiting.values()) {
      viaMain(read.query, read.params, read.options).then(resolve, reject);
    }
    waiting.clear();
  };
  const drop = () => {
    port?.close();
    port = null;
    toMain();
  };
  onPort((given) => {
    if (!given) return;
    asking = false;
    // What was held for this port goes on it; what the old one held, to main.
    const held = [...waiting.values()].filter((entry) => !entry.sent);
    for (const entry of held) waiting.delete(entry.read.id);
    drop();
    port = given;
    for (const entry of held) {
      waiting.set(entry.read.id, { ...entry, sent: true });
      given.postMessage(entry.read);
    }
    given.onmessage = ({ data }) => {
      const read = waiting.get(data.id);
      if (!read) return;
      waiting.delete(data.id);
      if (data.ok) read.resolve(data.value);
      else read.reject(new Error(data.message));
    };
    given.start();
  });
  onLost(() => {
    asking = false;
    drop();
  });
  if (askPort) {
    asking = true;
    askPort();
    later(() => {
      if (!asking) return;
      asking = false;
      toMain();
    }, waitMs);
  }
  return (query: string, params: unknown, options: unknown) => {
    if (!isWorkerQuery(query) || (!port && !asking))
      return viaMain(query, params, options);
    const read: PortRead = { id: ++next, query, params, options };
    const sent = port;
    return new Promise<unknown>((resolve, reject) => {
      waiting.set(read.id, { read, sent: sent !== null, resolve, reject });
      sent?.postMessage(read);
    });
  };
}
