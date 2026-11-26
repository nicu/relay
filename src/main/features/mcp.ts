import { randomBytes } from 'node:crypto';
import { chmodSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, clipboard } from 'electron';
import {
  MCP_CLIENT_KINDS,
  mcpConfigSnippet,
  mcpServerName,
  type McpClient,
  type McpStatus,
  type McpToolInfo,
} from '../../shared/mcp';
import { topics, type Topic } from '../../shared/data/topics';
import { errorMessage } from '../../shared/errors';
import { sharedAssistantLevel } from '../../shared/access';
import { errorRefs } from '../errors/log';
import type { AppContext } from '../core/context';
import type { CommandBus } from '../core/commands';
import type { StoreHub } from '../core/stores';
import type { Accounts } from '../accounts';
import { type Database } from '../db/database';
import type { McpRequestRepository } from '../db/mcp-requests';
import type { Secrets } from '../secrets';
import { accountView } from './accounts';
import {
  PORT_FILE,
  processAlive,
  readPortFile,
  type PortFile,
} from '../mcp/bridge';
import { createMcpClients } from '../mcp/clients';
import { legacyMcpClients } from '../db/mcp-clients';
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
  /** This account's clients and their tokens go (remove all data). */
  removeClients(): void;
}

const LABEL_MAX = 60;
/** A copied token leaves the clipboard after this long. */
const CLIPBOARD_CLEAR_MS = 60_000;
/** A failed listen is retried after this long, doubling up to the max. */
const RETRY_FIRST = 30_000;
const RETRY_MAX = 5 * 60_000;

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
 * The MCP server (docs/mcp-server.md › Accounts), the app's: one port, one
 * port file, whichever account is shown. Each client belongs to one account
 * (app.db) and its calls run only while Relay shows it. The open account
 * attaches its tools (`registerMcp`); a switch swaps them without restarting
 * the server, which stops only while the shown account has it off and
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
  /**
   * The server's failures (a listen, a request, a refusal), in the shown
   * account's error log; none open, a console warning.
   */
  const report = (what: string) => (message: string) => {
    if (!attached) return console.warn(message);
    attached.errors.record({
      source: 'mcp',
      command: `MCP ${what}`,
      message,
      ref: errorRefs.mcp(what),
    });
  };
  const log = report('server');

  /** A site's host, from an account's key or the registry. */
  const hostOf = (key: string) => {
    const entry = accounts.list().find((each) => each.key === key);
    return entry
      ? accountView(entry, accounts.shown()).host
      : key.split(' ')[0];
  };

  /**
   * Why a call can't run, or null: a client reaches the account it belongs
   * to only, and only while Relay shows it (docs/mcp-server.md › Accounts).
   */
  const refusal = (caller: McpCaller): string | null => {
    if (caller.assistant) return null;
    const own = caller.client.account;
    if (!accounts.list().some((entry) => entry.key === own))
      return 'This client’s Jira account is no longer in Relay. Add a client in Settings › Access for the account you want.';
    const shown = attached?.key ?? accounts.shown();
    if (!attached || !shown)
      return `Relay has no Jira account open now. Open ${hostOf(own)} in Relay first.`;
    if (shown !== own)
      return `Relay is showing ${hostOf(shown)}; this client is for ${hostOf(own)}. Switch to it in Relay first.`;
    return null;
  };

  /** A tool of the open account, run only for a client of that account. */
  const bound = (tool: McpToolDef): McpToolDef => ({
    ...tool,
    async run(args, caller) {
      const refused = refusal(caller);
      if (refused) return { ok: false, error: refused };
      return tool.run(args, caller);
    },
  });

  const toolset: McpToolset = {
    tools: () => (attached?.toolset.tools() ?? []).map(bound),
  };

  const toolInfo = (): McpToolInfo[] =>
    (attached?.toolset.tools() ?? []).map((tool) => ({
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
      report('port file')(
        `MCP: could not write ${PORT_FILE}: ${errorMessage(error)}`,
      );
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
        proofKey: key,
        toolset,
        disabledTools: () => attached?.disabledTools() ?? new Set<string>(),
        // Every AI assistant's one level; a client turned off stays off.
        level: (client) =>
          client.access === 'off'
            ? 'off'
            : (attached?.assistantsLevel() ?? 'off'),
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
      attached?.errors.recovered(errorRefs.mcp('listen'));
      return true;
    } catch (error) {
      const message = listenError(error, port);
      report('listen')(
        `MCP: could not listen on 127.0.0.1:${port}: ${message}`,
      );
      publish({ listening: false, port, error: message });
      return false;
    }
  };

  let retry: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = RETRY_FIRST;

  /** Listens while the shown account has its server on, on the chosen port. */
  const apply = () => {
    const wanted = attached && attached.serverOn() ? prefs().mcpPort : null;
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

  // As every toast: through the command that owns them.
  const toast = (message: string) =>
    void commands.run('app.toast', { message }, null);

  /**
   * Text holding a token, to the clipboard on the user's click: never to a
   * window. Cleared after a minute if it's still what the clipboard holds.
   */
  const copySecret = async (text: string, message: string) => {
    await clipboard.writeText(text);
    toast(`${message}. It leaves the clipboard in a minute.`);
    setTimeout(async () => {
      if ((await clipboard.readText()) === text) clipboard.clear();
    }, CLIPBOARD_CLEAR_MS).unref();
  };

  const copyConfig = (
    client: McpClient,
    token: string,
    message = 'Copied the config',
  ) =>
    copySecret(
      mcpConfigSnippet({
        kind: client.kind,
        port: prefs().mcpPort,
        token,
        // Named after its site: the AI app's config shows which it reaches.
        name: mcpServerName(hostOf(client.account)),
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

  commands.handle('mcp.copyConfig', ({ id }) => {
    const client = clients.get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    return copyConfig(client, tokenOf(id));
  });

  // The token itself, copied: the window that asked never sees it.
  commands.handle('mcp.revealToken', ({ id }) =>
    copySecret(tokenOf(id), 'Copied the token'),
  );

  // The client needs the new token at once, so its config is copied too.
  commands.handle('mcp.regenerateToken', ({ id }) => {
    const client = clients.get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    void copyConfig(client, clients.regenerate(id), 'Copied a new token');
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
 * were the app's move to the app's, as this account's.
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
  // Its clients are the account's: known once it has signed in, which an
  // account opened to sign in for the first time does only while open.
  const start = (key: string) => {
    const legacy = legacyMcpClients(db);
    if (legacy.rows.length > 0) {
      host.clients.adopt(legacy.rows, key);
      legacy.clear();
    }

    const prefs = () => stores.get('app.preferences');
    // Every AI assistant shares one level (`assistantAccess`, Nov 2026):
    // the first time, the lowest the Assistant and this account's clients
    // had (a client turned off stays off, apart), so none gets more.
    if (!prefs().assistantsShareAccess) {
      const shared = sharedAssistantLevel(
        prefs().assistantAccess,
        host.clients
          .list()
          .filter((client) => client.account === key)
          .map((client) => client.access),
      );
      void (async () => {
        if (shared !== prefs().assistantAccess)
          await context.commands.run(
            'settings.set',
            { key: 'assistantAccess', value: shared },
            null,
          );
        await context.commands.run(
          'settings.set',
          { key: 'assistantsShareAccess', value: true },
          null,
        );
      })();
    }
    // From a server level of Read or Off (before each client carried its
    // own): this account's clients drop to read only, once, so none gets
    // more than it had (docs/settings.md › Access).
    if (prefs().mcpClientsCap === 'read') {
      host.clients.capToRead(key);
      void context.commands.run(
        'settings.set',
        {
          key: 'mcpClientsCap',
          value: null,
        },
        null,
      );
    }
    context.scope.add(
      host.attach({
        key,
        // Its failed calls are recorded as the toolset was made.
        toolset,
        serverOn: () => prefs().mcpServer,
        assistantsLevel: () => prefs().assistantAccess,
        disabledTools: () => new Set(prefs().disabledTools),
        clientRemoved: (id) => {
          if (requests.denyClient(id, Date.now()) > 0)
            changed([topics.requests()]);
        },
        errors: context.errors,
      }),
    );
  };
  let started: string | null = accounts.shown();
  if (started) start(started);
  else
    context.scope.add(
      accounts.onChange(() => {
        const now = accounts.shown();
        if (started || !now || context.scope.closed) return;
        started = now;
        start(now);
      }),
    );

  return {
    removeClients: () => {
      if (started) host.clients.removeAccount(started);
    },
  };
}
