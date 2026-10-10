import { app } from 'electron';
import { topics } from '../../shared/data/topics';
import {
  BUILT_IN_DISPLAY,
  displayFor,
  normalizeDisplay,
  type IssueDisplayState,
} from '../../shared/issue-display';
import type { AppContext } from '../core/context';
import { createIssueRepository, type IssueRepository } from '../db/issues';
import {
  createSyncStateRepository,
  type SyncStateRepository,
} from '../db/sync-state';
import {
  createWorklogRepository,
  type WorklogRepository,
} from '../db/worklogs';
import {
  fetchAssignedIssues,
  fetchWeekWorklogs,
  findTestStepsField,
  isOfflineError,
} from '../jira';
import { broadcastChanged, SyncEngine } from '../sync/engine';
import type { JiraService } from './jira-connection';

/** Background refresh of the working set while the app runs. */
const REFRESH_EVERY = 5 * 60_000;

/** The local data and its sync, for features built on top (the inbox). */
export interface IssueData {
  issues: IssueRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  sync: SyncEngine;
  /** The site's "Test steps" custom field, once looked up. */
  testStepsField(): string | null;
}

/**
 * Issues and worklogs: the local tables, their sync with Jira, and the
 * `issue.*` / `issues.*` commands. main.ts routes the data IPC to them.
 */
export function registerIssues(
  context: AppContext,
  jira: JiraService,
): IssueData {
  const { commands, stores, settings, db } = context;
  const issues = createIssueRepository(db);
  const worklogs = createWorklogRepository(db);
  const syncState = createSyncStateRepository(db);
  const sync = new SyncEngine(syncState, isOfflineError);
  // Issue search reads every local issue, which the lists bring in.
  sync.relate((topic) => (topic.startsWith('list:') ? [topics.search()] : []));

  // Looked up once per connection; null when the site has no such field.
  let testStepsField: string | null | undefined;
  const assigned = topics.list('assigned');
  sync.register(assigned, async () => {
    const client = jira.client();
    if (!client) return;
    if (testStepsField === undefined) {
      testStepsField = await findTestStepsField(client).catch(() => null);
    }
    issues.replaceList(
      'assigned',
      await fetchAssignedIssues(client, testStepsField ? [testStepsField] : []),
    );
  });

  // One topic per week of the user's worklogs, fetched when a window reads it.
  const WEEK_PREFIX = 'worklogs:';
  sync.registerFamily(WEEK_PREFIX, (topic) => async () => {
    const client = jira.client();
    const account = settings.get('jira.account');
    const week = topic.slice(WEEK_PREFIX.length);
    if (!client || !account || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
    worklogs.replaceWeek(
      week,
      await fetchWeekWorklogs(client, account.id, week),
    );
  });

  commands.handle('issues.refresh', async () => {
    await sync.refreshAll({ force: true });
  });

  // Display options: a default plus per-view overrides, kept in settings.
  const stored = settings.get('issues.display');
  stores.define('issues.display', {
    defaults: normalizeDisplay(stored?.defaults ?? BUILT_IN_DISPLAY),
    views: Object.fromEntries(
      Object.entries(stored?.views ?? {}).map(([view, display]) => [
        view,
        normalizeDisplay(display),
      ]),
    ),
  });
  const saveDisplay = (state: IssueDisplayState) => {
    settings.set('issues.display', state);
    stores.set('issues.display', state);
  };

  commands.handle('issues.setDisplay', ({ view, change, toggleProperty }) => {
    // Merged here, against the current state, so quick successive changes
    // from any window never overwrite each other.
    const state = stores.get('issues.display');
    const current = { ...displayFor(state, view), ...change };
    if (toggleProperty) {
      current.properties = current.properties.includes(toggleProperty)
        ? current.properties.filter((p) => p !== toggleProperty)
        : [...current.properties, toggleProperty];
    }
    const display = normalizeDisplay(current);
    saveDisplay({ ...state, views: { ...state.views, [view]: display } });
  });

  commands.handle('issues.resetDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: _removed, ...views } = state.views;
    saveDisplay({ ...state, views });
  });

  commands.handle('issues.setDefaultDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: current, ...views } = state.views;
    saveDisplay({ defaults: current ?? displayFor(state, view), views });
  });

  commands.handle('issue.openInBrowser', async ({ key }) => {
    const site = settings.get('jira.site');
    if (!site) return;
    await commands.run('app.openExternal', {
      url: `${site.url}/browse/${encodeURIComponent(key)}`,
    });
  });
  commands.handle('issue.copyKey', async ({ key }) => {
    await commands.run('app.copyText', { text: key });
  });
  commands.handle('issue.copyLink', async ({ key }) => {
    const site = settings.get('jira.site');
    if (!site) return;
    await commands.run('app.copyText', {
      text: `${site.url}/browse/${encodeURIComponent(key)}`,
    });
  });

  // Follow the connection: sync on connect, forget everything on disconnect.
  let connected = stores.get('jira.connection').status === 'connected';
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const now = (value as { status: string }).status === 'connected';
    if (now && !connected) void sync.refreshAll({ force: true });
    if (!now && connected) {
      testStepsField = undefined;
      issues.clear();
      worklogs.clear();
      syncState.clear();
      const touched = new Set([
        ...sync.topics(),
        ...sync.status().map((status) => status.topic),
      ]);
      sync.reset();
      broadcastChanged([...touched]);
    }
    connected = now;
  });

  const refreshIfConnected = () => {
    if (connected) void sync.refreshAll();
  };
  setInterval(refreshIfConnected, REFRESH_EVERY);
  app.on('browser-window-focus', refreshIfConnected);

  return {
    issues,
    worklogs,
    syncState,
    sync,
    testStepsField: () => testStepsField ?? null,
  };
}
