// Relay's side of the browser bridge (docs/plans/browser-bridge.md): a socket
// in `userData` that native hosts connect to, one connection per browser
// profile running the extension. It keeps what each extension reports (its
// version, its tabs) and sends calls, each answered by id or failed by its
// time limit. A connection counts only once it proves it holds this launch's
// key (`proof.ts`): until then nothing it says is read. Electron-free.

import { chmodSync, rmSync } from 'node:fs';
import net from 'node:net';
import {
  parseTabRef,
  tabRef,
  type BridgeMethod,
  type BridgeParams,
  type BridgeResults,
  type BrowserTab,
  type ExtensionTab,
  type FromExtension,
  type ToExtension,
  type VideoStopped,
} from '../../shared/browser';
import { LineDecoder } from './host';
import {
  browserKeyFile,
  challenge,
  freshKey,
  PROOF_BYTES,
  PROOF_MS,
  proves,
  removeBrowserKeyFile,
  writeBrowserKeyFile,
} from './proof';

/** How long each kind of call may take before it fails. */
export const CALL_LIMITS: Record<BridgeMethod, number> = {
  tools: 10_000,
  // A tool may wait on the page (a search, a payment page): a minute.
  call: 60_000,
  // A whole page is a large picture to paint, encode and pass along.
  screenshot: 30_000,
  recordStart: 15_000,
  // Waits for the bodies still being read, then hands over a recording that
  // may be tens of megabytes.
  recordStop: 60_000,
  videoStart: 15_000,
  // Stops the recorder, which writes out the rest of the file.
  videoStop: 30_000,
  videoChunk: 30_000,
  open: 15_000,
  back: 15_000,
  handoff: 10_000,
  handoffEnd: 10_000,
  // A large page's tree is big to read; an act then reads it again.
  snapshot: 20_000,
  act: 30_000,
};

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface Connection {
  id: string;
  socket: net.Socket;
  /** Set once the extension says hello. */
  version: string | null;
  browser?: string;
  tabs: ExtensionTab[];
  pending: Map<number, Pending>;
}

/** Connected, but no tab is on a site the extension is turned on for. */
export const NO_SITE_ON =
  'A browser is connected, but no open tab is on a site turned on in Relay’s extension. Turn the site on from the extension’s toolbar button (the badge then shows the page’s tool count).';

/** Why a call can't go: said to the agent as it is. */
export class BrowserError extends Error {}

export const NOT_CONNECTED =
  'No browser is connected. Install Relay’s Chrome extension, run “Connect Chrome extension” from Relay’s command palette, and turn the extension on for the site.';

/** What {@link admit} needs of a socket. */
export interface AdmitSocket {
  write(line: string): unknown;
  destroy(): unknown;
  on(event: 'data', listener: (chunk: Buffer) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
}

/**
 * Sends the connection a nonce and reads nothing from it until it answers
 * HMAC(key, nonce): a wrong or missing answer, anything else first, more than
 * {@link PROOF_BYTES} before it, or no answer within `timeoutMs` closes it.
 * Once proven, `onAdmit` gives what receives every message after the proof.
 */
export function admit(
  socket: AdmitSocket,
  options: {
    key: string;
    timeoutMs?: number;
    onAdmit: () => (message: unknown) => void;
  },
) {
  const asked = challenge();
  let deliver: ((message: unknown) => void) | null = null;
  let refused = false;
  let received = 0;
  const refuse = () => {
    refused = true;
    clearTimeout(timer);
    socket.destroy();
  };
  const timer = setTimeout(() => {
    if (!deliver) refuse();
  }, options.timeoutMs ?? PROOF_MS);
  const lines = new LineDecoder();
  socket.on('data', (chunk) => {
    if (refused) return;
    if (!deliver) received += chunk.length;
    for (const message of lines.push(chunk)) {
      if (deliver) {
        deliver(message);
        continue;
      }
      if (!proves(options.key, asked.nonce, message)) return refuse();
      clearTimeout(timer);
      deliver = options.onAdmit();
    }
    if (!deliver && received > PROOF_BYTES) refuse();
  });
  socket.on('close', () => clearTimeout(timer));
  socket.write(`${JSON.stringify(asked)}\n`);
}

export class BrowserBridge {
  private server: net.Server | null = null;
  /** Every socket, proven or not, so stopping closes them all. */
  private sockets = new Set<net.Socket>();
  /** This launch's key, in the key file while listening. */
  private key: string | null = null;
  private connections = new Map<string, Connection>();
  private next = 1;
  private nextCall = 1;

  constructor(
    private options: {
      socketPath: string;
      /** Connections or tabs changed. */
      onChange?: () => void;
      /** The user said they're done with a hand-off, in the popup. */
      onHandoffDone?: (tab: string) => void;
      /** A video stopped in the browser, by Relay's tab id: Relay takes it. */
      onVideoReady?: (tab: string, video: VideoStopped) => void;
      limits?: Partial<Record<BridgeMethod, number>>;
      platform?: NodeJS.Platform;
      /** Where hosts read the key; beside the socket by default. */
      keyFile?: string;
      /** How long a connection has to prove itself. */
      proofMs?: number;
    },
  ) {}

  /** The key file hosts read while this bridge listens. */
  keyFile() {
    return (
      this.options.keyFile ??
      browserKeyFile(this.options.socketPath, this.options.platform)
    );
  }

  /**
   * Listens on the socket, readable and writable by this user only, with a
   * fresh key in the key file (mode `0600`) for hosts to prove themselves.
   */
  async start() {
    const { socketPath } = this.options;
    const unix = (this.options.platform ?? process.platform) !== 'win32';
    // One app holds the lock, so a socket or key file left here is a crashed
    // one's: both are replaced.
    if (unix) rmSync(socketPath, { force: true });
    const key = freshKey();
    writeBrowserKeyFile(this.keyFile(), {
      socket: socketPath,
      pid: process.pid,
      key,
    });
    this.key = key;
    const server = net.createServer((socket) => this.accept(socket));
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(socketPath, () => {
          server.off('error', reject);
          resolve();
        });
      });
    } catch (error) {
      removeBrowserKeyFile(this.keyFile(), key);
      this.key = null;
      throw error;
    }
    if (unix) chmodSync(socketPath, 0o600);
    this.server = server;
  }

  async stop() {
    for (const socket of this.sockets) socket.destroy();
    if (this.key) removeBrowserKeyFile(this.keyFile(), this.key);
    this.key = null;
    const server = this.server;
    this.server = null;
    if (server)
      await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /** Extensions connected now (said hello). */
  connected() {
    return [...this.connections.values()]
      .filter((c) => c.version !== null)
      .map((c) => ({
        id: c.id,
        version: c.version as string,
        ...(c.browser ? { browser: c.browser } : {}),
      }));
  }

  /** Every tab on a site the extension is on for, active ones first. */
  tabs(): BrowserTab[] {
    return [...this.connections.values()]
      .flatMap((c) =>
        c.tabs.map(({ tabId, ...tab }) => ({
          id: tabRef(c.id, tabId),
          ...tab,
        })),
      )
      .sort((a, b) => Number(b.active) - Number(a.active));
  }

  /** The tab as last reported, if its connection still holds it. */
  tab(ref: string): BrowserTab | undefined {
    return this.tabs().find((tab) => tab.id === ref);
  }

  /** Asks the extension holding `ref` to do `method`, and its answer. */
  call<M extends BridgeMethod>(
    ref: string,
    method: M,
    params: Omit<BridgeParams[M], 'tabId'>,
  ): Promise<BridgeResults[M]> {
    const parsed = parseTabRef(ref);
    const connection = parsed && this.connections.get(parsed.connection);
    if (!connection || connection.version === null) {
      return Promise.reject(
        new BrowserError(
          this.connected().length === 0
            ? NOT_CONNECTED
            : `No tab ${ref}: browser_tabs lists the tabs there are.`,
        ),
      );
    }
    return this.send(connection, method, {
      ...params,
      tabId: parsed.tabId,
    } as BridgeParams[M]);
  }

  /**
   * Asks the first connected browser (no tab to go by: opening a new one);
   * its answer, and which connection gave it, to name the tab after.
   */
  async callAny<M extends BridgeMethod>(
    method: M,
    params: BridgeParams[M],
  ): Promise<{ connection: string; result: BridgeResults[M] }> {
    const connection = [...this.connections.values()].find(
      (c) => c.version !== null,
    );
    if (!connection) throw new BrowserError(NOT_CONNECTED);
    return {
      connection: connection.id,
      result: await this.send(connection, method, params),
    };
  }

  private send<M extends BridgeMethod>(
    connection: Connection,
    method: M,
    params: BridgeParams[M],
  ): Promise<BridgeResults[M]> {
    const id = this.nextCall++;
    const limit = this.options.limits?.[method] ?? CALL_LIMITS[method];
    return new Promise<BridgeResults[M]>((resolve, reject) => {
      const timer = setTimeout(() => {
        connection.pending.delete(id);
        reject(
          new BrowserError(
            `The browser didn’t answer ${method} within ${Math.round(limit / 1000)}s.`,
          ),
        );
      }, limit);
      connection.pending.set(id, {
        resolve: resolve as (value: unknown) => void,
        reject,
        timer,
      });
      const message: ToExtension = { type: 'call', id, method, params };
      connection.socket.write(`${JSON.stringify(message)}\n`);
    });
  }

  private accept(socket: net.Socket) {
    const key = this.key;
    socket.on('error', () => undefined);
    if (!key) {
      socket.destroy();
      return;
    }
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    // Only a proven host becomes a connection: before that it has no id, no
    // tabs, and nothing it says is read.
    admit(socket, {
      key,
      timeoutMs: this.options.proofMs,
      onAdmit: () => {
        const connection: Connection = {
          id: `c${this.next++}`,
          socket,
          version: null,
          tabs: [],
          pending: new Map(),
        };
        this.connections.set(connection.id, connection);
        socket.on('close', () => {
          this.connections.delete(connection.id);
          for (const call of connection.pending.values()) {
            clearTimeout(call.timer);
            call.reject(new BrowserError('The browser disconnected.'));
          }
          connection.pending.clear();
          this.options.onChange?.();
        });
        return (message) => this.receive(connection, message as FromExtension);
      },
    });
  }

  private receive(connection: Connection, message: FromExtension) {
    if (!message || typeof message !== 'object') return;
    switch (message.type) {
      case 'hello':
        connection.version = String(message.version ?? '');
        if (typeof message.browser === 'string')
          connection.browser = message.browser;
        this.options.onChange?.();
        return;
      case 'tabs':
        connection.tabs = Array.isArray(message.tabs) ? message.tabs : [];
        this.options.onChange?.();
        return;
      case 'videoReady':
        if (connection.version !== null)
          this.options.onVideoReady?.(
            tabRef(connection.id, message.tabId),
            message.video,
          );
        return;
      case 'handoffDone':
        if (connection.version !== null)
          this.options.onHandoffDone?.(tabRef(connection.id, message.tabId));
        return;
      case 'reply': {
        const call = connection.pending.get(message.id);
        if (!call) return;
        connection.pending.delete(message.id);
        clearTimeout(call.timer);
        if (message.ok) call.resolve(message.result);
        else call.reject(new BrowserError(String(message.error)));
        return;
      }
    }
  }
}
