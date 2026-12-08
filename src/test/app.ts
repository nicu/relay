// The app with no window (docs/testing.md › The app without a window): main's
// features on a demo account, as `RELAY_DEMO` opens it for e2e, in a folder
// of the test's own. A test acts as a window does (`run`, `read`, `mutate`
// through the same IPC doors) or as automation and MCP do (`runInMain`), and
// reads what came of it: stores, reads, what main broadcast, what it handed
// the system, and, online, what reached the fake Jira.
//
// Mark the test file `// @vitest-environment node` and run it on the fake
// Electron (src/test/electron.ts):
//
//   vi.mock('electron', () => import('../../../test/electron'));
//
// Each app loads main's modules fresh (the demo's folder and Jira are read
// once, at import), so open one per test and close it after.

import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { vi } from 'vitest';
import type {
  CommandId,
  CommandParams,
  CommandResult,
} from '../shared/commands';
import type {
  QueryName,
  QueryParams,
  QueryResult,
} from '../shared/data/queries';
import type {
  MutationName,
  MutationParams,
  MutateOptions,
} from '../shared/data/mutations';
import type { Snapshot } from '../shared/data/models';
import type { ReadOptions } from '../shared/bridge';
import type { Source } from '../shared/data/tables';
import type { StoreId, StoreMap } from '../shared/stores';
import type { OutboundRecord } from '../main/outbound/outbound';
import type { McpToolResult } from '../main/mcp/types';
import type { AccessLevel } from '../shared/access';
import type { AccountContext } from '../main/account/context';
import type { FakeJira } from '../../e2e/fake-jira/server';
import { settle } from './settle';
import type { FakeWorker } from './assistant-worker';
import { builtPlugins } from './plugins';

/**
 * The plugins that ship with Relay, by their folders in examples/: those
 * with a manifest (examples/common/ is code they share).
 */
const EXAMPLES = path.resolve(__dirname, '../../examples');
const PLUGIN_IDS = readdirSync(EXAMPLES, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isDirectory() &&
      existsSync(path.join(EXAMPLES, entry.name, 'plugin.json')),
  )
  .map((entry) => entry.name);

export interface TestAppOptions {
  /**
   * Online against a fake Jira started from the demo's seed (the e2e one,
   * `e2e/fake-jira/`, answering in this process); offline, as the demo
   * opens, when left out.
   */
  jira?: boolean;
  /**
   * The built-in plugins, built from source for it (`src/test/plugins.ts`):
   * their commands run in a plugin process as the app's do, its end in this
   * process. Without it, running one fails saying so.
   */
  plugins?: boolean;
}

export interface TestApp {
  /** The demo's folder: its accounts, databases and files. */
  folder: string;
  /** The fake Jira, when the app is online. */
  jira: FakeJira | null;
  /** The fake Electron the app runs on: its connection, pages and handlers. */
  electron: typeof import('./electron');
  /** The open account, as main holds it. */
  account: AccountContext;
  /** A command run from a window, as a click or a key runs it. */
  run<K extends CommandId>(
    id: K,
    ...params: undefined extends CommandParams<K>
      ? [params?: CommandParams<K>]
      : [params: CommandParams<K>]
  ): Promise<CommandResult<K> | undefined>;
  /** A command run in main with no window, as MCP, the tray and rules do. */
  runInMain<K extends CommandId>(
    id: K,
    ...params: undefined extends CommandParams<K>
      ? [params?: CommandParams<K>]
      : [params: CommandParams<K>]
  ): Promise<CommandResult<K>>;
  /** A read from a window: local data now, a stale topic refreshed after. */
  read<Q extends QueryName>(
    query: Q,
    params: QueryParams<Q>,
    /** `{ sync: false }`: what's stored alone, no topic refreshed (a menu's read). */
    options?: ReadOptions,
  ): Promise<QueryResult<Q>>;
  /** A write from a window: undoable unless `undoable: false`. */
  mutate<M extends MutationName>(
    mutation: M,
    params: MutationParams<M>,
    options?: MutateOptions,
  ): Promise<void>;
  /**
   * An MCP client's tool call (`Claude Code`, at `level`), served as the
   * server serves that level: a tool the level doesn't reach fails as
   * unknown, as it does for a client.
   */
  mcp(
    tool: string,
    args?: Record<string, unknown>,
    level?: Exclude<AccessLevel, 'off'>,
  ): Promise<McpToolResult>;
  /** A store's value, as a window's `useStore` reads it. */
  store<K extends StoreId>(id: K): StoreMap[K];
  /** Every `data:changed` main broadcast to windows (the tables written), in order. */
  changed(): Source[][];
  /** The window commands main ran in the test's window (a dialog it opened), in order. */
  dispatched(): { id: CommandId; params: unknown }[];
  /** What main handed the system (links, files, notifications…), recorded. */
  outbound(): readonly OutboundRecord[];
  /**
   * The Assistant's worker main forked last, which the test plays: what the
   * model does and how the turn ends (`answer`, `say`). Undefined before
   * the first turn.
   */
  assistant(): FakeWorker | undefined;
  /**
   * The next dialog main shows is answered with its first button, as the
   * user approving it (e2e's `approveNextDialog`); the fake refuses any other.
   */
  approveNextDialog(): void;
  /**
   * The connection goes, or comes back: Electron's `net` says so, and the
   * window tells main it's back (`app.wentOnline`), as the page hears it.
   */
  setOnline(online: boolean): Promise<void>;
  /** Lets what the last step started in the background finish. */
  settle(): Promise<void>;
  close(): Promise<void>;
}

const isFake = (
  module: Partial<typeof import('./electron')>,
): module is typeof import('./electron') =>
  typeof module.openPage === 'function';

/** The URL main hears a window's IPC from: the app's own page. */
const fromPage = (page: { getURL(): string }) => ({
  sender: page,
  senderFrame: { url: page.getURL() },
});

export async function createTestApp(
  options: TestAppOptions = {},
): Promise<TestApp> {
  const folder = mkdtempSync(path.join(tmpdir(), 'relay-test-app-'));
  const codes = options.plugins ? await builtPlugins(PLUGIN_IDS) : null;
  // Main's modules again for this app: the demo's folder and Jira are read
  // from the environment as they load.
  vi.resetModules();
  // No build folder: a plugin's code is the one built above.
  vi.doMock('../main/plugins/built', () => ({
    builtPluginCode: (id: string) => {
      const code = codes?.get(id);
      if (code === undefined)
        throw new Error(
          `The test app has no plugin ${id}: createTestApp({ plugins: true }).`,
        );
      return code;
    },
  }));
  const electron = (await import('electron')) as unknown as Partial<
    typeof import('./electron')
  >;
  if (!isFake(electron))
    throw new Error(
      "A test app runs on the fake Electron: vi.mock('electron', () => import('…/test/electron')) in the test file.",
    );
  vi.stubGlobal('MAIN_WINDOW_VITE_DEV_SERVER_URL', '');
  vi.stubGlobal('MAIN_WINDOW_VITE_NAME', 'main_window');
  electron.paths.userData = folder;

  let jira: FakeJira | null = null;
  if (options.jira) {
    const { FakeJira } = await import('../../e2e/fake-jira/server');
    jira = new FakeJira(folder).inProcess();
  }
  // Nothing leaves the test: the fake Jira answers in this process, and any
  // other request fails as the demo's guard fails it (demo/network.ts).
  const fake = jira;
  vi.stubGlobal(
    'fetch',
    (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (fake && url.origin === fake.origin) return fake.fetch(input, init);
      return Promise.reject(
        new TypeError(
          `fetch failed: a test app reaches nothing (${url.origin}).`,
        ),
      );
    },
  );
  vi.stubEnv('RELAY_DEMO', folder);
  vi.stubEnv('RELAY_DEMO_JIRA', jira?.origin ?? '');
  vi.stubEnv('RELAY_DEMO_NOW', '');
  electron.connection.online = jira !== null;

  const [
    { CommandBus },
    { StoreHub },
    { openAccounts },
    { openAccount },
    { openAppDatabase },
    { appScope },
    { demoSecrets },
    { systemOutbound },
    { createCaptureHub },
    { registerMcpServer },
    { registerBusIpc },
    { servedTools },
    { BUS_IPC },
    { DATA_IPC },
  ] = await Promise.all([
    import('../main/core/commands'),
    import('../main/core/stores'),
    import('../main/accounts'),
    import('../main/account/open'),
    import('../main/db/app-database'),
    import('../main/account/scope'),
    import('../main/demo'),
    import('../main/outbound/system'),
    import('../main/browser/capture-hub'),
    import('../main/features/mcp'),
    import('../main/core/bus-ipc'),
    import('../main/mcp/server'),
    import('../shared/bridge'),
    import('../shared/data/sync'),
  ]);

  const accounts = openAccounts(folder);
  const appData = openAppDatabase(folder);
  const commands = new CommandBus();
  const stores = new StoreHub();
  const secrets = demoSecrets();
  const scope = appScope();
  const mcpBridge = () => ({ command: 'relay', args: [] });
  const mcp = registerMcpServer({
    commands,
    stores,
    secrets,
    accounts,
    db: appData.db,
    mcpBridge,
    scope,
  });
  const outbound = systemOutbound(true);
  const windows = {
    get: () => undefined,
    open: () => undefined,
    close: () => undefined,
    set: () => undefined,
    delete: () => undefined,
    previewFrame: () => undefined,
    framePreview: 'none',
    frameInfo: () => ({}),
  };
  const account = openAccount({
    commands,
    stores,
    windows: windows as never,
    appSettings: appData.settings,
    appDb: appData.db,
    scope,
    secrets,
    accounts,
    outbound,
    mcp,
    mcpBridge,
    captures: createCaptureHub(path.join(folder, 'captures')),
  });
  // Jira starts from the seed as written, before anything the test changes.
  void jira?.state;
  registerBusIpc(commands, stores, {
    record: (error) => account.errors.record(error),
  });
  const page = electron.openPage();

  const handler = (channel: string) => {
    const handle = electron.handlers.get(channel);
    if (!handle) throw new Error(`Nothing handles ${channel}.`);
    return handle;
  };
  const event = fromPage(page);

  return {
    folder,
    jira,
    electron,
    account,
    run: (id, ...params) => handler(BUS_IPC.run)(event, id, params[0]) as never,
    runInMain: (id, ...params) =>
      commands.run(id, params[0] as never, null) as never,
    read: async (query, params, readOptions) => {
      const snapshot = (await handler(DATA_IPC.read)(
        event,
        query,
        params,
        readOptions,
      )) as Snapshot<QueryResult<typeof query>>;
      return snapshot.data;
    },
    mutate: async (mutation, params, mutateOptions) => {
      await handler(DATA_IPC.mutate)(event, mutation, params, mutateOptions);
    },
    mcp: async (name, args = {}, level = 'read-write') => {
      const served = servedTools(mcp.toolset, level);
      const tool = served.find((each) => each.name === name);
      if (!tool) return { ok: false, error: `Unknown tool: ${name}` };
      return tool.run(args, {
        level,
        client: {
          id: 'claude-code',
          kind: 'claude-code',
          label: 'Claude Code',
          account: accounts.shown() ?? '',
          access: level,
          createdAt: 0,
          lastUsedAt: null,
          reportedName: null,
          reportedVersion: null,
        },
      });
    },
    store: (id) => stores.get(id),
    changed: () =>
      page.sent
        .filter(([channel]) => channel === DATA_IPC.changed)
        .map(([, written]) => written as Source[]),
    dispatched: () =>
      page.sent
        .filter(([channel]) => channel === BUS_IPC.dispatch)
        .map(([, id, params]) => ({ id: id as CommandId, params })),
    outbound: () => outbound.records(),
    assistant: () => electron.assistantWorkers.at(-1),
    approveNextDialog: () => {
      const { dialog } = electron;
      const original = dialog.showMessageBox;
      dialog.showMessageBox = (async () => {
        dialog.showMessageBox = original;
        return { response: 0, checkboxChecked: false };
      }) as never;
    },
    setOnline: async (online) => {
      electron.connection.online = online;
      if (online)
        await handler(BUS_IPC.run)(event, 'app.wentOnline', undefined);
      await settle();
    },
    settle: () => settle(),
    close: async () => {
      await settle();
      account.close();
      scope.close();
      appData.db.close();
      electron.pages.splice(0);
      electron.windows.splice(0);
      electron.handlers.clear();
      electron.assistantWorkers.splice(0);
      vi.doUnmock('../main/plugins/built');
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
