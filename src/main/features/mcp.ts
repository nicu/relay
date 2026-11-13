import { randomBytes } from 'node:crypto';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, clipboard } from 'electron';
import {
  MCP_CLIENT_KINDS,
  mcpConfigSnippet,
  type McpClient,
  type McpStatus,
  type McpToolInfo,
} from '../../shared/mcp';
import type { Preferences } from '../../shared/settings';
import { TOAST_MS } from '../../shared/undo';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import type { McpRequestRepository } from '../db/mcp-requests';
import {
  PORT_FILE,
  processAlive,
  readPortFile,
  type PortFile,
} from '../mcp/bridge';
import { createMcpClients } from '../mcp/clients';
import {
  listenError,
  startMcpHttpServer,
  type McpHttpServer,
  type McpServeMode,
} from '../mcp/server';
import type { McpToolset } from '../mcp/types';

export interface McpFeature {
  /** Removes every client and its token (remove all data). */
  removeAllClients(): void;
}

const LABEL_MAX = 60;
/** A copied token leaves the clipboard after this long. */
const CLIPBOARD_CLEAR_MS = 60_000;
/** A failed listen is retried after this long, doubling up to the max. */
const RETRY_FIRST = 30_000;
const RETRY_MAX = 5 * 60_000;

const log = (message: string) => console.warn(message);

/**
 * A tool's description up to its first sentence's end, for Settings: a `.`
 * or `:` before a space, outside code spans and parentheses, and not an
 * abbreviation like "e.g.".
 */
function summaryOf(description: string) {
  let code = false;
  let depth = 0;
  let end = description.length;
  for (let i = 0; i < description.length; i++) {
    const char = description[i];
    if (char === '`') code = !code;
    if (code) continue;
    if (char === '(') depth++;
    else if (char === ')') depth = Math.max(0, depth - 1);
    else if (
      depth === 0 &&
      (char === '.' || char === ':') &&
      /\s/.test(description[i + 1] ?? ' ') &&
      !/(^|[\s(])[a-z]\.[a-z]$/i.test(description.slice(Math.max(0, i - 4), i))
    ) {
      end = i;
      break;
    }
  }
  return `${description.slice(0, end).replace(/`/g, '').trim()}.`;
}

/**
 * The MCP server (docs/mcp-server.md): listens while `mcpMode` isn't `off`,
 * restarts when the mode or port changes, publishes `mcp.status`, and
 * handles the `mcp.*` client commands. Copy confirmations show in the
 * `app.toast` store (defined by the undo feature).
 */
export function registerMcp(
  context: AppContext,
  {
    toolset,
    requests,
    changed,
  }: {
    toolset: McpToolset;
    /** Approval requests: a removed client's pending ones are denied. */
    requests: McpRequestRepository;
    /** Announces changed topics (sync.changed). */
    changed: (topics: Topic[]) => void;
  },
): McpFeature {
  const { commands, stores, db, secrets } = context;
  const clients = createMcpClients(db, secrets);
  const portFile = path.join(app.getPath('userData'), PORT_FILE);

  const prefs = () => stores.get('app.preferences');

  // A call that fails goes in the error log, so the user (and `get_errors`)
  // can read later what an outside app tried and why it didn't work.
  const loggedTools = toolset.tools().map((tool) => ({
    ...tool,
    async run(...call: Parameters<typeof tool.run>) {
      const result = await tool.run(...call);
      if (!result.ok) {
        context.errors.record({
          source: 'mcp',
          command: tool.name,
          message: result.error,
          details: { extra: { client: call[1].client.label } },
        });
      }
      return result;
    },
  }));
  const logged: McpToolset = { tools: () => loggedTools };

  const tools: McpToolInfo[] = toolset.tools().map((tool) => ({
    name: tool.name,
    mode: tool.mode,
    summary: summaryOf(tool.description),
  }));
  let status: McpStatus = {
    listening: false,
    port: prefs().mcpPort,
    clients: clients.list(),
    tools,
  };
  stores.define('mcp.status', status);
  const publish = (change: Partial<McpStatus> = {}) => {
    status = { ...status, clients: clients.list(), ...change };
    stores.set('mcp.status', status);
  };

  // ---- Listener -----------------------------------------------------------

  let server: McpHttpServer | null = null;
  /** What the listener runs with now (`off` when stopped). */
  let running = { mode: 'off' as Preferences['mcpMode'], port: 0 };
  // Starts and stops run one after another, never interleaved.
  let queue = Promise.resolve();

  // The user's only: it holds the key the bridge checks the server with.
  // `mode` applies only when the file is created, so it is set again.
  const writePortFile = (file: PortFile) => {
    try {
      writeFileSync(portFile, JSON.stringify(file), { mode: 0o600 });
      chmodSync(portFile, 0o600);
    } catch (error) {
      log(`MCP: could not write ${PORT_FILE}: ${String(error)}`);
    }
  };
  const removePortFile = () => rmSync(portFile, { force: true });

  // Left by an app that crashed (or an older version): it would point the
  // bridge at a port anything may take now. Another running instance's is kept.
  const stale = readPortFile(portFile);
  if (!stale || !processAlive(stale.pid)) removePortFile();

  const stop = async () => {
    const current = server;
    server = null;
    removePortFile();
    if (current) await current.close();
  };

  /** Starts listening; false when it couldn't (the error is published). */
  const start = async (mode: McpServeMode, port: number) => {
    // A fresh key per listen: a bridge proves each server before its token.
    const key = randomBytes(32).toString('hex');
    try {
      server = await startMcpHttpServer({
        port,
        mode,
        proofKey: key,
        toolset: logged,
        disabledTools: () => new Set(prefs().mcpDisabledTools),
        version: app.getVersion(),
        authenticate: (token) => clients.authenticate(token),
        onInitialize: (client, info) => {
          if (clients.reported(client.id, info.name, info.version)) publish();
        },
        onRequest: (client) => {
          if (clients.used(client.id, Date.now())) publish();
        },
        log,
      });
      // Its account closed while it started: another account's server
      // takes the port, and the port file is theirs.
      if (context.scope.closed) {
        void server.close();
        server = null;
        return false;
      }
      writePortFile({ port: server.port, pid: process.pid, key });
      publish({ listening: true, port: server.port, error: undefined });
      return true;
    } catch (error) {
      const message = listenError(error, port);
      log(`MCP: could not listen on 127.0.0.1:${port}: ${message}`);
      publish({ listening: false, port, error: message });
      return false;
    }
  };

  let retry: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = RETRY_FIRST;

  const apply = () => {
    if (context.scope.closed) return;
    const { mcpMode: mode, mcpPort: port } = prefs();
    if (mode === running.mode && port === running.port) return;
    if (retry) clearTimeout(retry);
    retry = null;
    const wanted = { mode, port };
    running = wanted;
    queue = queue.then(async () => {
      await stop();
      if (mode === 'off') {
        publish({ listening: false, port, error: undefined });
        return;
      }
      if (await start(mode, port)) {
        retryDelay = RETRY_FIRST;
        return;
      }
      // Not running after all: a later apply (or the retry) tries again,
      // as long as the preferences still want it on.
      if (running !== wanted || context.scope.closed) return;
      running = { mode: 'off', port: 0 };
      retry = setTimeout(() => {
        retry = null;
        apply();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
    });
  };

  stores.subscribe((id) => {
    if (id === 'app.preferences') apply();
  });
  apply();

  // The port file must not outlive the app: a stale one points the bridge at
  // a dead port (it then says to open the app, which is still right).
  const close = () => {
    if (retry) clearTimeout(retry);
    removePortFile();
    void server?.close();
    server = null;
  };
  context.scope.on(app, 'will-quit', close);
  // Another account opening starts its own server on the same port.
  context.scope.add(close);

  // ---- Clients ------------------------------------------------------------

  const toast = (message: string) => {
    // Its own id space, far from the undo feature's counter.
    const id = Date.now();
    stores.set('app.toast', { id, message });
    setTimeout(() => {
      if (stores.get('app.toast')?.id === id) stores.set('app.toast', null);
    }, TOAST_MS);
  };

  /**
   * Text holding a token, to the clipboard on the user's click: never to a
   * window. Cleared after a minute if it's still what the clipboard holds.
   */
  const copySecret = async (text: string, message: string) => {
    await clipboard.writeText(text);
    toast(`${message} · clears in a minute`);
    setTimeout(async () => {
      if ((await clipboard.readText()) === text) clipboard.clear();
    }, CLIPBOARD_CLEAR_MS).unref();
  };

  const copyConfig = (
    client: McpClient,
    token: string,
    message = 'Config copied',
  ) =>
    copySecret(
      mcpConfigSnippet({
        kind: client.kind,
        port: prefs().mcpPort,
        token,
        bridge:
          client.kind === 'claude-desktop' ? context.mcpBridge() : undefined,
      }),
      message,
    );

  const tokenOf = (id: string) => {
    const token = clients.token(id);
    if (!token) {
      throw new Error(
        'The token could not be read from the credential store. Regenerate it.',
      );
    }
    return token;
  };

  commands.handle('mcp.addClient', ({ kind }) => {
    const label =
      MCP_CLIENT_KINDS.find((entry) => entry.kind === kind)?.label ?? 'Other';
    const { client, token } = clients.add(kind, label);
    publish();
    void copyConfig(client, token);
    return client.id;
  });

  commands.handle('mcp.renameClient', ({ id, label }) => {
    const next = label.trim().slice(0, LABEL_MAX);
    if (!next) return;
    clients.rename(id, next);
    publish();
  });

  // Checked on every request, so a narrowed client loses writes at once.
  commands.handle('mcp.setClientAccess', ({ id, access }) => {
    clients.setAccess(id, access);
    publish();
  });

  commands.handle('mcp.copyConfig', ({ id }) => {
    const client = clients.get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    return copyConfig(client, tokenOf(id));
  });

  // The token itself, copied: the window that asked never sees it.
  commands.handle('mcp.revealToken', ({ id }) =>
    copySecret(tokenOf(id), 'Token copied'),
  );

  // The client needs the new token at once, so its config is copied too.
  commands.handle('mcp.regenerateToken', ({ id }) => {
    const client = clients.get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    void copyConfig(client, clients.regenerate(id), 'New token copied');
    publish();
  });

  commands.handle('mcp.removeClient', ({ id }) => {
    clients.remove(id);
    publish();
    // Its requests can't be checked any more; they leave the review.
    if (requests.denyClient(id, Date.now()) > 0) changed([topics.requests()]);
  });

  return {
    removeAllClients() {
      clients.removeAll();
      publish();
    },
  };
}
