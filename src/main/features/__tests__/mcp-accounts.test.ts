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
import { fakeErrors } from '../../../test/errors';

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

/** A tool that answers with its arguments. */
const echoTool: McpToolDef = {
  name: 'get_issue',
  description: 'An issue.',
  mode: 'read',
  input: {},
  run: async (args) => ({ ok: true, data: args }),
};

const WORK = 'https://work.atlassian.net acc-1';
const SIDE = 'https://side.atlassian.net acc-2';

/** The app's MCP host, Work shown with MCP off (so nothing listens), Side signed in too, and a client of Work. */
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
  const detach = host.attach({
    key: WORK,
    toolset: { tools: () => [echoTool] },
    serverOn: () => false,
    disabledTools: () => new Set(),
    assistantsLevel: () => 'read' as const,
    clientRemoved: () => {},
    errors: fakeErrors(),
  });
  const { client } = host.clients.add('claude-code', 'Claude Code');
  const caller = (): McpCaller => ({
    client: host.clients.get(client.id)!,
    level: 'read',
  });
  const tool = (name: string) =>
    host.toolset.tools().find((each) => each.name === name)!;
  return { host, accounts, client, caller, tool, detach };
}

describe('MCP clients bound to their account', () => {
  it('runs a call for a client of the account shown', async () => {
    const { tool, caller } = setUp();
    expect(await tool('get_issue').run({ key: 'W-1' }, caller())).toEqual({
      ok: true,
      data: { key: 'W-1' },
    });
    // The tools are as they were: no argument for an account.
    expect(Object.keys(tool('get_issue').input)).toEqual([]);
    expect(tool('list_accounts')).toBeUndefined();
  });

  it('refuses a call while another account is shown, naming both sites', async () => {
    const { host, accounts, tool, caller, detach } = setUp();
    detach();
    accounts.show(SIDE);
    host.attach({
      key: SIDE,
      toolset: { tools: () => [echoTool] },
      serverOn: () => false,
      disabledTools: () => new Set(),
      assistantsLevel: () => 'read' as const,
      clientRemoved: () => {},
      errors: fakeErrors(),
    });
    expect(await tool('get_issue').run({ key: 'S-1' }, caller())).toEqual({
      ok: false,
      error:
        'Relay is showing side.atlassian.net; this client is for work.atlassian.net. Switch to it in Relay first.',
    });
  });

  it('refuses a call while no account is open', async () => {
    const { host, detach, caller } = setUp();
    const tools = host.toolset.tools();
    detach();
    expect(host.toolset.tools()).toEqual([]);
    const result = await tools[0].run({}, caller());
    expect(!result.ok && result.error).toMatch(
      /^Relay has no Jira account open now/,
    );
  });

  it('lists only the shown account’s clients in Settings', () => {
    const { host, accounts, detach, client } = setUp();
    expect(host.clients.list().map((each) => each.id)).toEqual([client.id]);
    detach();
    accounts.show(SIDE);
    expect(host.clients.list()).toEqual([]);
  });
});

describe('The MCP server across a switch', () => {
  const account = (key: string, mode: 'off' | 'read' | 'read-write') => ({
    key,
    toolset: { tools: () => [] },
    serverOn: () => mode !== 'off',
    disabledTools: () => new Set<string>(),
    assistantsLevel: () => 'read' as const,
    clientRemoved: () => {},
    errors: fakeErrors(),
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
