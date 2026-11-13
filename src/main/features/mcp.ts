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
import { TOAST_MS } from '../../shared/undo';
import { topics, type Topic } from '../../shared/data/topics';
import { z } from 'zod';
import type { AppContext } from '../core/context';
import type { CommandBus } from '../core/commands';
import type { StoreHub } from '../core/stores';
import type { Accounts } from '../accounts';
import { rowsOf, type Database } from '../db/database';
import type { McpRequestRepository } from '../db/mcp-requests';
import type { Secrets } from '../secrets';
import { accountView } from './accounts';
import {
  PORT_FILE,
  processAlive,
  readPortFile,
  type PortFile,
} from '../mcp/bridge';
import { createMcpClients, type LegacyMcpClient } from '../mcp/clients';
import {
  listenError,
  startMcpHttpServer,
  type McpHttpServer,
} from '../mcp/server';
import type {
  McpAccount,
  McpCaller,
  McpHost,
  McpToolDef,
  McpToolset,
} from '../mcp/types';

export interface McpFeature {
  /** No client may reach this account any more (remove all data). */
  forgetAccount(): void;
}

/** The tools' optional `account` argument (docs/plans/multi-account.md › MCP). */
const ACCOUNT_ARGUMENT =
  'The Jira site to act on (its host, `acme.atlassian.net`, or name); only the one Relay shows is open. Leave it out for that one. `list_accounts` lists them.';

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
 * The MCP server (docs/mcp-server.md), the app's: one port, one port file,
 * one set of clients (app.db), whichever account is shown. The open account
 * attaches its tools (`registerMcp`); a switch swaps them without restarting
 * the server, which stops only while the shown account's mode is `off` and
 * restarts only when the port changes. Publishes `mcp.status` and handles
 * the `mcp.*` client commands. Copy confirmations show in the `app.toast`
 * store (defined by the undo feature).
 */
export function registerMcpServer({
  commands,
  stores,
  secrets,
  accounts,
  db,
  mcpBridge,
  scope,
}: {
  commands: CommandBus;
  stores: StoreHub;
  secrets: Secrets;
  accounts: Accounts;
  /** app.db, holding the clients. */
  db: Database;
  mcpBridge: AppContext['mcpBridge'];
  scope: AppContext['scope'];
}): McpHost {
  const clients = createMcpClients(db, secrets, () => accounts.shown());
  const portFile = path.join(app.getPath('userData'), PORT_FILE);
  // Read only once an account is open: it defines the preferences.
  const prefs = () => stores.get('app.preferences');

  let attached: McpAccount | null = null;

  const views = () =>
    accounts.list().map((entry) => accountView(entry, accounts.shown()));

  /** Each Jira account, and what this client may do in it. */
  const listAccounts: McpToolDef = {
    name: 'list_accounts',
    description:
      "Every Jira site Relay is signed in to, which one it shows (the only one open: tools act on it), and what this client may do in each (`off`, `read`, `read-write`). Pass a site's host as `account` to say which site a call is meant for.",
    mode: 'read',
    input: {},
    run: async (_args, caller) => ({
      ok: true,
      data: views().map((view) => ({
        site: view.name,
        host: view.host,
        shown: view.shown,
        signedIn: view.signedIn,
        access: clients.accessIn(caller.client.id, view.key),
      })),
    }),
  };

  /**
   * Why a call can't run in the shown account, or null: it names another
   * account (only the shown one is open), or this client may not reach it.
   */
  const refusal = (named: unknown, caller: McpCaller): string | null => {
    const all = views();
    const shown = all.find((view) => view.shown);
    if (!shown || !attached) return 'No Jira account is open in Relay now.';
    if (typeof named === 'string' && named.trim()) {
      const wanted = named
        .trim()
        .toLowerCase()
        .replace(/^https?:\/\//, '');
      const match = all.find((view) =>
        [view.key, view.host, view.name, view.host.split('.')[0]]
          .map((name) => name.toLowerCase())
          .includes(wanted.replace(/\/.*$/, '')),
      );
      if (!match)
        return `Relay has no Jira account "${named.trim()}"; list_accounts lists them.`;
      if (!match.shown)
        return `${match.host} isn't open in Relay, which shows ${shown.host} now. Switch to it in Relay first.`;
    }
    if (!caller.local && caller.client.access === 'off')
      return `This client may not reach ${shown.host}: allow it in Relay's Settings › MCP while ${shown.name} is shown.`;
    return null;
  };

  /** A tool of the shown account, with `account` to name the site it means. */
  const withAccount = (tool: McpToolDef): McpToolDef => ({
    ...tool,
    input: {
      ...tool.input,
      account: z.string().optional().describe(ACCOUNT_ARGUMENT),
    },
    async run(args, caller) {
      const { account, ...rest } = args;
      const refused = refusal(account, caller);
      if (refused) return { ok: false, error: refused };
      return tool.run(rest, caller);
    },
  });

  const toolset: McpToolset = {
    tools: () => [
      listAccounts,
      ...(attached?.toolset.tools() ?? []).map(withAccount),
    ],
  };

  const toolInfo = (): McpToolInfo[] =>
    [listAccounts, ...(attached?.toolset.tools() ?? [])].map((tool) => ({
      name: tool.name,
      mode: tool.mode,
      summary: summaryOf(tool.description),
    }));

  let status: McpStatus = {
    listening: false,
    port: 0,
    clients: clients.list(),
    tools: toolInfo(),
  };
  stores.define('mcp.status', status);
  const publish = (change: Partial<McpStatus> = {}) => {
    status = { ...status, clients: clients.list(), ...change };
    stores.set('mcp.status', status);
  };

  // ---- Listener -----------------------------------------------------------

  let server: McpHttpServer | null = null;
  /** The port listened on now; null when stopped. */
  let running: number | null = null;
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
  const start = async (port: number) => {
    // A fresh key per listen: a bridge proves each server before its token.
    const key = randomBytes(32).toString('hex');
    try {
      server = await startMcpHttpServer({
        port,
        // The shown account's, read per request: a switch needs no restart.
        mode: () => (attached?.mode() === 'read-write' ? 'read-write' : 'read'),
        proofKey: key,
        toolset,
        disabledTools: () => attached?.disabledTools() ?? new Set<string>(),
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

  /** Listens while the shown account's mode isn't `off`, on the chosen port. */
  const apply = () => {
    const wanted =
      attached && attached.mode() !== 'off' ? prefs().mcpPort : null;
    if (wanted === running) return;
    if (retry) clearTimeout(retry);
    retry = null;
    running = wanted;
    queue = queue.then(async () => {
      await stop();
      if (wanted === null) {
        publish({ listening: false, error: undefined });
        return;
      }
      if (await start(wanted)) {
        retryDelay = RETRY_FIRST;
        return;
      }
      // Not running after all: a later apply (or the retry) tries again,
      // as long as the preferences still want it on.
      if (running !== wanted) return;
      running = null;
      retry = setTimeout(() => {
        retry = null;
        apply();
      }, retryDelay);
      retryDelay = Math.min(retryDelay * 2, RETRY_MAX);
    });
  };

  stores.subscribe((id) => {
    if (id === 'app.preferences' && attached) apply();
  });

  // The port file must not outlive the app: a stale one points the bridge at
  // a dead port (it then says to open the app, which is still right).
  scope.on(app, 'will-quit', () => {
    if (retry) clearTimeout(retry);
    removePortFile();
    void server?.close();
    server = null;
  });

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
        bridge: client.kind === 'claude-desktop' ? mcpBridge() : undefined,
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
    attached?.clientRemoved(id);
  });

  return {
    clients,
    toolset,
    attach(account) {
      attached = account;
      publish({ tools: toolInfo() });
      apply();
      // Detached on a switch: the server keeps listening, so a call
      // meanwhile hears no account is open, and the next one attaches.
      return () => {
        if (attached !== account) return;
        attached = null;
        publish({ tools: toolInfo() });
      };
    },
  };
}

/**
 * The open account's part of MCP (docs/plans/multi-account.md › MCP): its
 * tools, logged to its error log when a call fails, attached to the app's
 * server while it is open. Clients its own database held from before they
 * were the app's move to the app's, with their access here.
 */
export function registerMcp(
  context: AppContext,
  {
    host,
    toolset,
    requests,
    changed,
  }: {
    host: McpHost;
    toolset: McpToolset;
    /** Approval requests: a removed client's pending ones are denied. */
    requests: McpRequestRepository;
    /** Announces changed topics (sync.changed). */
    changed: (topics: Topic[]) => void;
  },
): McpFeature {
  const { stores, db, accounts } = context;
  const key = accounts.shown();
  if (!key) return { forgetAccount: () => {} };

  const legacy = rowsOf<LegacyMcpClient>(
    db.prepare('SELECT * FROM mcp_clients').all(),
  );
  if (legacy.length > 0) {
    host.clients.adopt(legacy, key);
    db.prepare('DELETE FROM mcp_clients').run();
  }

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

  const prefs = () => stores.get('app.preferences');
  context.scope.add(
    host.attach({
      key,
      toolset: { tools: () => loggedTools },
      mode: () => prefs().mcpMode,
      disabledTools: () => new Set(prefs().mcpDisabledTools),
      clientRemoved: (id) => {
        if (requests.denyClient(id, Date.now()) > 0)
          changed([topics.requests()]);
      },
    }),
  );

  return { forgetAccount: () => host.clients.forgetAccount(key) };
}
