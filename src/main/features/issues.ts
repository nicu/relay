import { app } from 'electron';
import { topics } from '../../shared/data/topics';
import {
  BUILT_IN_DISPLAY,
  displayFor,
  normalizeDisplay,
  type IssueDisplayState,
} from '../../shared/issue-display';
import type { AppContext } from '../core/context';
import { createQueries } from '../data/queries';
import { createIssueRepository } from '../db/issues';
import { createSyncStateRepository } from '../db/sync-state';
import { createWorklogRepository } from '../db/worklogs';
import { registerDataIpc } from '../ipc/data';
import {
  fetchAssignedIssues,
  fetchWeekWorklogs,
  isOfflineError,
} from '../jira';
import { broadcastChanged, SyncEngine } from '../sync/engine';
import type { JiraService } from './jira-connection';

/** Background refresh of the working set while the app runs. */
const REFRESH_EVERY = 5 * 60_000;

/**
 * Issues and worklogs: the local tables, their sync with Jira, the data IPC
 * that renderers read through, and the `issue.*` / `issues.*` commands.
 */
export function registerIssues(context: AppContext, jira: JiraService) {
  const { commands, stores, settings, db } = context;
  const issues = createIssueRepository(db);
  const worklogs = createWorklogRepository(db);
  const syncState = createSyncStateRepository(db);
  const sync = new SyncEngine(syncState, isOfflineError);

  const assigned = topics.list('assigned');
  sync.register(assigned, async () => {
    const client = jira.client();
    if (!client) return;
    issues.replaceList('assigned', await fetchAssignedIssues(client));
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

  registerDataIpc(createQueries({ issues, worklogs, syncState }), sync);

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

  // Follow the connection: sync on connect, forget everything on disconnect.
  let connected = stores.get('jira.connection').status === 'connected';
  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    const now = (value as { status: string }).status === 'connected';
    if (now && !connected) void sync.refreshAll({ force: true });
    if (!now && connected) {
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
}
