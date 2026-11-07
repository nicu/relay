// A window's reads (the preload's `data.read`, docs/data-layer.md › Read
// worker): the queries the data process serves go on the port main hands
// the page; every other read, and all of them without a port, go to main.
// A read waiting when the process stops is asked of main instead.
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
}

export function createPortReads({ viaMain, onPort, onLost }: PortReadsDeps) {
  let port: ReadPort | null = null;
  let next = 0;
  const waiting = new Map<
    number,
    {
      read: PortRead;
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
    drop();
    port = given;
    given.onmessage = ({ data }) => {
      const read = waiting.get(data.id);
      if (!read) return;
      waiting.delete(data.id);
      if (data.ok) read.resolve(data.value);
      else read.reject(new Error(data.message));
    };
    given.start();
  });
  onLost(drop);
  return (query: string, params: unknown, options: unknown) => {
    if (!port || !isWorkerQuery(query)) return viaMain(query, params, options);
    const read: PortRead = { id: ++next, query, params, options };
    const sent = port;
    return new Promise<unknown>((resolve, reject) => {
      waiting.set(read.id, { read, resolve, reject });
      sent.postMessage(read);
    });
  };
}
