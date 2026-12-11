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
import type { SecretName, Secrets } from '../../secrets';
import { registerMcpServer } from '../mcp';
import { fakeErrors } from '../../../test/errors';
import { settle } from '../../../test/settle';

const userData = vi.hoisted(() => ({ dir: '' }));
vi.mock('electron', () => {
  const app = Object.assign(new (require('node:events').EventEmitter)(), {
    getPath: () => userData.dir,
    getVersion: () => '1.0.0',
  });
  return {
    app,
    clipboard: { writeText: () => undefined, readText: () => '' },
    webContents: { getAllWebContents: () => [] },
  };
});
/** Each listen's port, and the ports taken by something else. */
const server = vi.hoisted(() => ({
  starts: [] as number[],
  taken: new Set<number>(),
}));
vi.mock('../../mcp/server', () => ({
  listenError: () => 'in use',
  startMcpHttpServer: async (options: { port: number }) => {
    server.starts.push(options.port);
    if (server.taken.has(options.port)) throw new Error('EADDRINUSE');
    return { port: options.port, close: async () => undefined };
  },
}));

const made: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  server.starts = [];
  server.taken.clear();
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

/** The MCP host with Work open and its server on, on a port something else holds. */
async function listenOnTakenPort() {
  // Only the retry's timer is the test's; settle's turns stay real.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  userData.dir = mkdtempSync(path.join(tmpdir(), 'relay-mcp-retry-'));
  made.push(userData.dir);
  const accounts = openAccounts(userData.dir);
  accounts.claim(WORK);
  const stores = new StoreHub();
  const port = DEFAULT_PREFERENCES.mcpPort;
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  server.taken.add(port);
  const errors = fakeErrors();
  const host = registerMcpServer({
    commands: new CommandBus(),
    stores,
    secrets: memorySecrets(),
    accounts,
    db: openAppDatabase(userData.dir).db,
    mcpBridge: () => ({ command: 'relay', args: [] }),
    scope: createScope(),
  });
  host.attach({
    key: WORK,
    toolset: { tools: () => [] },
    serverOn: () => true,
    assistantsLevel: () => 'read' as const,
    clientRemoved: () => {},
    errors,
  });
  await settle();
  const setPreferences = (change: Partial<typeof DEFAULT_PREFERENCES>) =>
    stores.set('app.preferences', {
      ...stores.get('app.preferences'),
      ...change,
    });
  return { port, stores, errors, setPreferences };
}

describe('the MCP server after a failed listen', () => {
  it('waits for its retry when an unrelated preference changes', async () => {
    const { port, stores, errors, setPreferences } = await listenOnTakenPort();
    expect(server.starts).toEqual([port]);
    expect(stores.get('mcp.status')).toMatchObject({
      listening: false,
      error: 'in use',
    });
    expect(errors.recorded).toHaveLength(1);

    setPreferences({ autoUpdate: !DEFAULT_PREFERENCES.autoUpdate });
    await settle();
    expect(server.starts).toEqual([port]);

    // The backoff's time: it tries again, and this time the port is free.
    server.taken.clear();
    await vi.advanceTimersByTimeAsync(30_000);
    await settle();
    expect(server.starts).toEqual([port, port]);
    expect(stores.get('mcp.status')).toMatchObject({ listening: true, port });
  });

  it('listens on a new port at once, without waiting for the retry', async () => {
    const { port, stores, setPreferences } = await listenOnTakenPort();
    const other = port + 1;

    setPreferences({ mcpPort: other });
    await settle();
    expect(server.starts).toEqual([port, other]);
    expect(stores.get('mcp.status')).toMatchObject({
      listening: true,
      port: other,
    });

    // The old port's retry was dropped: nothing tries it again.
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    await settle();
    expect(server.starts).toEqual([port, other]);
  });
});
