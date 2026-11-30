// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import { CACHE_FILE, CACHE_VERSION, openDatabase } from '../../db/database';
import { createSettings } from '../../db/settings';
import { fakeJira, issueDto } from '../../sync/__tests__/issue-data-harness';
import { fakeErrors } from '../../../test/errors';
import { registerIssues } from '../issues';
import { registerOffline } from '../offline';

// After a new version made Jira's copy again (docs/data-layer.md › Two
// files), it's read again as Fetch Everything reads it, its progress
// saying why; on the app's own features, Jira and the network faked.
const connection = vi.hoisted(() => ({ online: true }));
vi.mock('electron', () => ({
  app: { on: () => undefined, removeListener: () => undefined },
  powerMonitor: { on: () => undefined, removeListener: () => undefined },
  net: { isOnline: () => connection.online },
  webContents: { getAllWebContents: () => [] },
  BrowserWindow: { getFocusedWindow: () => null },
}));

let folder: string | null = null;
let scope: ReturnType<typeof createScope>;

/** An account's database as a new version opens it: its cache made again, or not. */
function database(rebuilt: boolean) {
  folder = mkdtempSync(join(tmpdir(), 'relay-refill-'));
  const file = join(folder, 'relay.db');
  openDatabase(file).close();
  if (rebuilt) {
    const cache = new DatabaseSync(join(folder, CACHE_FILE));
    cache.exec(`PRAGMA user_version = ${CACHE_VERSION === 1 ? 2 : 1}`);
    cache.close();
  }
  return openDatabase(file);
}

function boot({ rebuilt }: { rebuilt: boolean }) {
  const db = database(rebuilt);
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  stores.define('jira.connection', { status: 'connected' } as never);
  stores.define('app.page', null);
  stores.define('app.toast', null);
  scope = createScope();
  const commands = new CommandBus();
  // A part it couldn't read is said in a toast.
  commands.handle('app.toast', () => undefined);
  const context = {
    db,
    appDb: db,
    stores,
    scope,
    settings: createSettings(db),
    commands,
    errors: fakeErrors(),
  } as unknown as AppContext;
  const jira = fakeJira();
  jira.answers.search = () => [issueDto('NW-1')];
  const service = { client: () => jira.client } as never;
  const data = registerIssues(context, service);
  registerOffline(context, {
    jira: service,
    data,
    attachments: { cache: async () => undefined } as never,
    avatars: { cache: async () => undefined } as never,
  });
  const progress = () => stores.get('issues.fetchEverything');
  return { db, data, jira, stores, progress };
}

beforeEach(() => {
  connection.online = true;
  vi.useFakeTimers();
});
afterEach(() => {
  scope.close();
  vi.useRealTimers();
  if (folder) rmSync(folder, { recursive: true, force: true });
  folder = null;
});

describe('Jira’s copy, made again by a new version', () => {
  it('is read again on open, its progress saying why', async () => {
    const { data, jira, progress } = boot({ rebuilt: true });
    await vi.advanceTimersByTimeAsync(0);
    // Under way: the title bar's list says it's reading Jira again.
    expect(progress()).toMatchObject({ refill: true });
    await vi.advanceTimersByTimeAsync(5_000);

    expect(jira.searchIssues).toHaveBeenCalled();
    expect(data.issues.list('assigned').map((issue) => issue.key)).toEqual([
      'NW-1',
    ]);
    expect(progress()).toMatchObject({ running: false, refill: true });
  });

  it('waits for the connection, then reads', async () => {
    connection.online = false;
    const { data, jira, progress } = boot({ rebuilt: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(progress().running).toBe(false);
    expect(jira.searchIssues).not.toHaveBeenCalled();

    connection.online = true;
    data.sync.wentOnline();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(progress()).toMatchObject({ running: false, refill: true });
    expect(data.issues.list('assigned')).toHaveLength(1);
  });

  it('isn’t read again when the copy was kept', async () => {
    const { progress } = boot({ rebuilt: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(progress()).toMatchObject({ running: false });
    expect(progress().refill).toBeUndefined();
  });
});
