// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { openAccounts } from '../../accounts';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import { StoreHub } from '../../core/stores';
import { openAppDatabase } from '../../db/app-database';
import type { McpCaller, McpToolDef } from '../../mcp/types';
import type { SecretName, Secrets } from '../../secrets';
import { registerMcpServer } from '../mcp';

const userData = vi.hoisted(() => ({ dir: '' }));
vi.mock('electron', () => {
  const app = Object.assign(new (require('node:events').EventEmitter)(), {
    getPath: () => userData.dir,
    getVersion: () => '1.0.0',
  });
  return {
    app,
    clipboard: { writeText: () => undefined, readText: () => '' },
    BrowserWindow: { getFocusedWindow: () => null },
    webContents: { getAllWebContents: () => [] },
  };
});
const server = vi.hoisted(() => ({
  starts: [] as number[],
  closes: 0,
}));
vi.mock('../../mcp/server', () => ({
  listenError: () => 'refused',
  startMcpHttpServer: async (options: { port: number }) => {
    server.starts.push(options.port);
    return {
      port: options.port,
      close: async () => {
        server.closes++;
      },
    };
  },
}));

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const memorySecrets = (): Secrets => {
  const values = new Map<SecretName, string>();
  return {
    get: (name) => values.get(name) ?? null,
    set: (name, value) => void values.set(name, value),
    delete: (name) => void values.delete(name),
  };
};

const WORK = 'https://work.atlassian.net acc-1';
const SIDE = 'https://side.atlassian.net acc-2';

/** The app's MCP host, Work shown with MCP off (so nothing listens), Side signed in too. */
function setUp() {
  userData.dir = mkdtempSync(path.join(tmpdir(), 'relay-mcp-host-'));
  made.push(userData.dir);
  const accounts = openAccounts(userData.dir);
  accounts.claim(WORK);
  accounts.describe(WORK, {
    site: { name: 'Work', url: 'https://work.atlassian.net' },
    signedIn: true,
  });
  accounts.prepare(SIDE);
  accounts.describe(SIDE, {
    site: { name: 'Side', url: 'https://side.atlassian.net' },
    signedIn: true,
  });
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  const host = registerMcpServer({
    commands: new CommandBus(),
    stores,
    secrets: memorySecrets(),
    accounts,
    db: openAppDatabase(userData.dir).db,
    mcpBridge: () => ({ command: 'relay', args: [] }),
    scope: createScope(),
  });
  const echo: McpToolDef = {
    name: 'get_issue',
    description: 'An issue.',
    mode: 'read',
    input: {},
    run: async (args) => ({ ok: true, data: args }),
  };
  const detach = host.attach({
    key: WORK,
    toolset: { tools: () => [echo] },
    mode: () => 'off',
    disabledTools: () => new Set(),
    clientRemoved: () => {},
  });
  const { client } = host.clients.add('claude-code', 'Claude Code');
  const caller = (): McpCaller => ({
    client: host.clients.get(client.id)!,
    canWrite: false,
  });
  const tool = (name: string) =>
    host.toolset.tools().find((each) => each.name === name)!;
  return { host, accounts, client, caller, tool, detach };
}

describe('MCP across accounts', () => {
  it('lists every account, the shown one, and this client’s access in each', async () => {
    const { tool, caller } = setUp();
    const result = await tool('list_accounts').run({}, caller());
    expect(result).toEqual({
      ok: true,
      data: [
        {
          site: 'Work',
          host: 'work.atlassian.net',
          shown: true,
          signedIn: true,
          access: 'read',
        },
        {
          site: 'Side',
          host: 'side.atlassian.net',
          shown: false,
          signedIn: true,
          access: 'off',
        },
      ],
    });
  });

  it('runs a tool on the shown account, named or not, without passing `account` on', async () => {
    const { tool, caller } = setUp();
    expect(await tool('get_issue').run({ key: 'W-1' }, caller())).toEqual({
      ok: true,
      data: { key: 'W-1' },
    });
    for (const name of [
      'work.atlassian.net',
      'Work',
      'https://work.atlassian.net/',
    ])
      expect(
        await tool('get_issue').run({ key: 'W-1', account: name }, caller()),
      ).toEqual({ ok: true, data: { key: 'W-1' } });
    expect(Object.keys(tool('get_issue').input)).toContain('account');
  });

  it('refuses an account that isn’t open, and one it doesn’t know', async () => {
    const { tool, caller } = setUp();
    expect(
      await tool('get_issue').run({ account: 'side.atlassian.net' }, caller()),
    ).toEqual({
      ok: false,
      error:
        "side.atlassian.net isn't open in Relay, which shows work.atlassian.net now. Switch to it in Relay first.",
    });
    expect(
      await tool('get_issue').run({ account: 'nowhere' }, caller()),
    ).toEqual({
      ok: false,
      error: 'Relay has no Jira account "nowhere"; list_accounts lists them.',
    });
  });

  it('refuses a client the shown account gives no access', async () => {
    const { host, tool, caller, client } = setUp();
    host.clients.setAccess(client.id, 'off');
    const result = await tool('get_issue').run({}, caller());
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toMatch(
      /may not reach work\.atlassian\.net/,
    );
  });

  it('serves only list_accounts while no account is open', () => {
    const { host, detach } = setUp();
    detach();
    expect(host.toolset.tools().map((each) => each.name)).toEqual([
      'list_accounts',
    ]);
  });
});

describe('The MCP server across a switch', () => {
  const account = (key: string, mode: 'off' | 'read' | 'read-write') => ({
    key,
    toolset: { tools: () => [] },
    mode: () => mode,
    disabledTools: () => new Set<string>(),
    clientRemoved: () => {},
  });

  it('keeps listening from one account to the next, and stops for one with MCP off', async () => {
    const { host, detach } = setUp();
    server.starts = [];
    server.closes = 0;
    detach();
    const first = host.attach(account(WORK, 'read'));
    await vi.waitFor(() => expect(server.starts).toHaveLength(1));

    // A switch: Work closes, Side opens, both with MCP on.
    first();
    const second = host.attach(account(SIDE, 'read-write'));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(server.starts).toHaveLength(1);
    expect(server.closes).toBe(0);

    // An account with MCP off: nothing listens while it's shown.
    second();
    host.attach(account(WORK, 'off'));
    await vi.waitFor(() => expect(server.closes).toBe(1));
    expect(server.starts).toHaveLength(1);
  });
});
