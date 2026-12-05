// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { createScope } from '../../account/scope';
import { CommandBus } from '../../core/commands';
import type { AppContext } from '../../core/context';
import { StoreHub } from '../../core/stores';
import { createOutboxRepository } from '../../db/outbox';
import { createSettings } from '../../db/settings';
import { fakeJira } from '../../sync/__tests__/issue-data-harness';
import { toIssueRow } from '../../jira/issues';
import { issueDto, refused } from '../../sync/__tests__/issue-data-harness';
import { registerIssues } from '../issues';
import { registerOffline } from '../offline';
import { registerOutbox } from '../outbox';
import { fakeErrors } from '../../../test/errors';

// The rule (docs/data-layer.md › The cache rule): a manual refresh bypasses
// the cache, and everything else uses it until it's outside the window. On
// the app's own listeners and commands, the system's events sent by hand.
const system = vi.hoisted(() => {
  const listeners = new Map<string, Set<() => void>>();
  return {
    emit: (event: string) => listeners.get(event)?.forEach((run) => run()),
    emitter: {
      on(event: string, run: () => void) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)?.add(run);
      },
      removeListener(event: string, run: () => void) {
        listeners.get(event)?.delete(run);
      },
    },
  };
});
vi.mock('electron', () => ({
  app: system.emitter,
  // The user is at the machine: the sync's idle check reads none.
  powerMonitor: { ...system.emitter, getSystemIdleTime: () => 0 },
  net: { isOnline: () => true },
  webContents: { getAllWebContents: () => [] },
  BrowserWindow: { getFocusedWindow: () => null },
}));

const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;

function boot() {
  const db = testDatabase();
  const stores = new StoreHub();
  stores.define('app.preferences', DEFAULT_PREFERENCES);
  stores.define('jira.connection', { status: 'connected' } as never);
  stores.define('app.page', null);
  stores.define('app.toast', null);
  scope = createScope();
  const context = {
    db,
    appDb: testDatabase(),
    stores,
    scope,
    settings: createSettings(db),
    commands: new CommandBus(),
    errors: fakeErrors(),
  } as unknown as AppContext;
  const jira = fakeJira();
  const addComment = vi.fn(async () => {
    throw new Error('not expected');
  });
  Object.assign(jira.client, { issueComments: { addComment } });
  // A change Jira refuses is noticed (notify.post, registered by the app's
  // notifications): nothing to show here.
  context.commands.handle('notify.post', () => undefined);
  const service = { client: () => jira.client } as never;
  const data = registerIssues(context, service);
  return { context, db, data, jira, addComment, service };
}

let scope: ReturnType<typeof createScope>;
beforeEach(() => void vi.useFakeTimers({ now: T }));
afterEach(() => {
  scope.close();
  vi.useRealTimers();
});

describe('focusing the window', () => {
  it('reads nothing from Jira, even what has gone stale', async () => {
    const { data, jira } = boot();
    await data.sync.refresh(topics.list('assigned'));
    const asked = () =>
      jira.searchIssues.mock.calls.length + jira.getFields.mock.calls.length;
    const before = asked();
    vi.setSystemTime(T + 20 * MINUTE);
    for (let i = 0; i < 5; i++) system.emit('browser-window-focus');
    await vi.advanceTimersByTimeAsync(0);
    expect(asked()).toBe(before);

    // The background reads it, focused or not.
    await vi.advanceTimersByTimeAsync(MINUTE);
    expect(asked()).toBeGreaterThan(before);
  });

  it('doesn’t cut short a queued change’s backoff', async () => {
    const { context, db, data, addComment, service } = boot();
    const repo = createOutboxRepository(db);
    const outbox = registerOutbox(context, service, data, {
      sweep: () => undefined,
    } as never);
    const id = outbox.enqueue({
      issueKey: 'NW-1',
      kind: 'comment.add',
      target: 'local:1',
      payload: { body: 'Hi', author: { id: 'me', name: 'Me' } },
      base: null,
      origin: 'app',
    });
    await vi.advanceTimersByTimeAsync(0);
    // Tried, and backing off.
    repo.setState(id as number, 'queued', { nextAt: T + 10 * MINUTE });
    addComment.mockClear();

    system.emit('browser-window-focus');
    await vi.advanceTimersByTimeAsync(0);
    expect(addComment).not.toHaveBeenCalled();
  });
});

describe('the cache rule', () => {
  async function cached() {
    const app = boot();
    const { data, jira } = app;
    jira.answers.projects = [{ key: 'NW', name: 'Northwind' }];
    const asked = () =>
      jira.searchIssues.mock.calls.length +
      jira.getFields.mock.calls.length +
      jira.searchProjects.mock.calls.length +
      jira.bulkFetchIssues.mock.calls.length;
    const lists = [topics.list('assigned'), topics.list('triage')];
    // All of it read once.
    await data.sync.refreshAll();
    await vi.advanceTimersByTimeAsync(0);
    await data.sync.refreshAll();
    await vi.advanceTimersByTimeAsync(0);
    return { ...app, asked, lists, before: asked() };
  }

  it('everything else uses the cache inside the window', async () => {
    const { context, data, asked, lists, before } = await cached();
    for (const minute of [1, 2, 3, 4]) {
      system.emit('browser-window-focus');
      system.emit('resume');
      await context.commands.run('app.wentOnline', undefined, null);
      for (const topic of lists) await data.sync.read(topic);
      await vi.advanceTimersByTimeAsync(MINUTE - 10_000);
      expect(asked(), `minute ${minute}`).toBe(before);
    }
  });

  it('outside it, the background reads again', async () => {
    const { asked, before } = await cached();
    await vi.advanceTimersByTimeAsync(6 * MINUTE);
    expect(asked()).toBeGreaterThan(before);
  });

  it('Refresh Everything bypasses it', async () => {
    const { context, asked, before } = await cached();
    await context.commands.run('sync.refreshAll', undefined, null);
    expect(asked()).toBeGreaterThan(before);
  });

  it('⌘R and Try again bypass it', async () => {
    const { context, jira, lists } = await cached();
    const searches = jira.searchIssues.mock.calls.length;
    await context.commands.run('sync.retry', { topic: lists[0] }, null);
    expect(jira.searchIssues.mock.calls.length).toBe(searches + 1);
  });
});

describe('nothing automatic bypasses it', () => {
  function withIssue() {
    const app = boot();
    const { context, data, service } = app;
    data.issues.replaceList('assigned', [toIssueRow(issueDto('NW-1'))!]);
    const outbox = registerOutbox(context, service, data, {
      sweep: () => undefined,
    } as never);
    const run = (id: string, params?: unknown) =>
      context.commands.run(id as never, params as never, null);
    return { ...app, outbox, run };
  }

  it('signing in again reads nothing inside the window', async () => {
    const { context, data, jira } = boot();
    await data.sync.refresh(topics.list('assigned'));
    jira.searchIssues.mockClear();
    const to = (status: string) =>
      context.stores.set('jira.connection', { status } as never);
    to('verifying');
    to('connected');
    await vi.advanceTimersByTimeAsync(0);
    const asked = jira.searchIssues.mock.calls.map(([params]) =>
      JSON.stringify(params),
    );
    expect(asked.filter((jql) => jql.includes('assignee'))).toEqual([]);
  });

  it.each([
    ['testField', 'customfield_1'],
    ['keepDays', 90],
    ['keepDays', 7],
  ])('changing %s to %s waits for the window', async (name, value) => {
    const { context, data, jira } = boot();
    await data.sync.refresh(topics.list('assigned'));
    jira.searchIssues.mockClear();
    context.stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      [name]: value,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('a page’s own lookup is cached; Refresh Issue isn’t', async () => {
    const { run, jira } = withIssue();
    jira.answers.bulk = () => [];
    // Bulk fetch asks for what it didn't answer on its own.
    jira.getIssue.mockRejectedValue(refused(404, 'No such issue'));
    const look = () => run('issues.refresh', { key: 'NW-9', ifStale: true });
    for (let i = 0; i < 3; i++) await look();
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
    await run('issues.refresh', { key: 'NW-9' });
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(2);
  });

  it('a menu without moves for the status asks once', async () => {
    const { run, jira } = withIssue();
    jira.getIssue.mockImplementation(async () => {
      throw refused(500, 'Jira fell over');
    });
    for (let i = 0; i < 3; i++)
      await run('issues.transitions', { key: 'NW-1' });
    expect(jira.getIssue).toHaveBeenCalledTimes(1);
  });

  it('a move’s screen is read once, until Jira refuses the move', async () => {
    const { run, jira, data } = withIssue();
    const getTransitions = vi.fn(async () => ({
      transitions: [{ id: '31', fields: {} }],
    }));
    Object.assign(jira.client.issues, { getTransitions });
    data.issueDetails.replaceExtras(
      'NW-1',
      {
        transitions: {
          from: '1',
          moves: [
            {
              transitionId: '31',
              to: { id: '3', name: 'Done', category: 'done' },
            },
          ],
        },
      } as never,
      T,
    );
    for (let i = 0; i < 3; i++)
      await run('issues.moveAsks', { key: 'NW-1', statusId: '3' });
    expect(getTransitions).toHaveBeenCalledTimes(1);
  });

  it('coming back online keeps a server error’s backoff', async () => {
    const { run, db, outbox, addComment } = withIssue();
    const id = outbox.enqueue({
      issueKey: 'NW-1',
      kind: 'comment.add',
      target: 'local:1',
      payload: { body: 'Hi', author: { id: 'me', name: 'Me' } },
      base: null,
      origin: 'app',
    });
    await vi.advanceTimersByTimeAsync(0);
    createOutboxRepository(db).setState(id as number, 'queued', {
      nextAt: T + 10 * MINUTE,
    });
    addComment.mockClear();
    for (let i = 0; i < 5; i++) await run('app.wentOnline');
    await vi.advanceTimersByTimeAsync(0);
    expect(addComment).not.toHaveBeenCalled();
  });

  it('Fetch Everything skips what it just read', async () => {
    const { context, data, run, jira, service } = withIssue();
    registerOffline(context, {
      jira: service,
      data,
      attachments: { cache: async () => true } as never,
      avatars: { cache: async () => true } as never,
    });
    const fetchAll = () =>
      run('issues.fetchEverything', { keys: ['NW-1'], phases: ['details'] });
    await fetchAll();
    await fetchAll();
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(1);
  });
});
