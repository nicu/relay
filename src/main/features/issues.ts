import { app, net, powerMonitor } from 'electron';
import type { Issue } from '../../shared/data/models';
import { topics, type Topic } from '../../shared/data/topics';
import {
  BUILT_IN_DISPLAY,
  displayFor,
  normalizeDisplay,
  type IssueDisplayState,
} from '../../shared/issue-display';
import type { AppContext } from '../core/context';
import {
  createIssueDetailsRepository,
  type IssueDetailsRepository,
} from '../db/issue-details';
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
  fetchCustomFields,
  fetchIssueDetails,
  fetchWeekWorklogs,
  findSprintField,
  findTestStepsField,
  isOfflineError,
  jqlSyntaxError,
  searchJql,
  type JiraClient,
  type SiteField,
} from '../jira';
import { broadcastChanged, SyncEngine } from '../sync/engine';
import type { JiraService } from './jira-connection';

/** After a wake, give the network a moment before syncing. */
const WAKE_DELAY = 5_000;
/** `issues.jqlSearch`: results per search by default, and at most. */
const JQL_LIMIT = 50;
const JQL_MAX = 200;
/** The `jql` list keeps this many results across searches, newest first. */
const JQL_KEEP = 500;
const JQL_OFFLINE = 'Jira is offline; use search_issues for the local cache.';

/** The local data and its sync, for features built on top (the inbox). */
export interface IssueData {
  issues: IssueRepository;
  /** Descriptions and comment threads, per issue (topic `issue:KEY`). */
  issueDetails: IssueDetailsRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  sync: SyncEngine;
  /**
   * The testing instructions field: the one chosen in Settings, else the
   * site's "Test steps" custom field once looked up.
   */
  testStepsField(): string | null;
  /** The site's sprint custom field, once looked up. */
  sprintField(): string | null;
  /**
   * Custom fields issue searches request so they land in `raw` (test steps,
   * sprint), once the site's fields are looked up.
   */
  extraIssueFields(): string[];
  /** Looks up the site's custom fields, once per connection. */
  loadFields(): Promise<void>;
  /** The signed-in user's account id. */
  me(): string | null;
  /** The site's custom fields, once looked up (empty until then). */
  customFields(): SiteField[];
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
  const issueDetails = createIssueDetailsRepository(db);
  const worklogs = createWorklogRepository(db);
  const syncState = createSyncStateRepository(db);
  const sync = new SyncEngine(syncState, isOfflineError);
  // Issue search reads every local issue, which the lists bring in.
  sync.relate((topic) => (topic.startsWith('list:') ? [topics.search()] : []));

  // The site's custom fields: looked up once per connection.
  let siteFields: SiteField[] | undefined;
  let loadingFields: Promise<void> | undefined;
  const loadFields = (client: JiraClient) => {
    if (siteFields) return Promise.resolve();
    loadingFields ??= fetchCustomFields(client)
      .then((fields) => {
        siteFields = fields;
      })
      .catch(() => undefined)
      .finally(() => {
        loadingFields = undefined;
      });
    return loadingFields;
  };
  const testStepsField = () =>
    stores.get('app.preferences').testField ??
    (siteFields ? findTestStepsField(siteFields) : null);
  const sprintField = () => (siteFields ? findSprintField(siteFields) : null);
  const extraIssueFields = () =>
    [testStepsField(), sprintField()].filter(
      (field): field is string => field !== null,
    );

  const assigned = topics.list('assigned');
  sync.register(assigned, async (stale) => {
    const client = jira.client();
    if (!client) return;
    await loadFields(client);
    const rows = await fetchAssignedIssues(client, extraIssueFields());
    if (stale()) return;
    issues.replaceList('assigned', rows);
  });

  // The Settings modal's live values; the fields picker needs the site's fields.
  sync.register(topics.settings(), async () => {
    const client = jira.client();
    if (client) await loadFields(client);
  });

  // One topic per week of the user's worklogs, fetched when a window reads it.
  const WEEK_PREFIX = 'worklogs:';
  sync.registerFamily(WEEK_PREFIX, (topic) => async (stale) => {
    const client = jira.client();
    const account = settings.get('jira.account');
    const week = topic.slice(WEEK_PREFIX.length);
    if (!client || !account || !/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
    const rows = await fetchWeekWorklogs(client, account.id, week);
    if (stale()) return;
    worklogs.replaceWeek(week, rows);
  });

  // One topic per issue: its description and comment thread, fetched when a
  // window or MCP reads it and kept warm in the background sweep after that.
  // Its query also shows the issue's row and stored activity, so it changes
  // with the lists and the inbox too.
  const ISSUE_PREFIX = 'issue:';
  const detailTopics = new Set<Topic>();
  sync.registerFamily(ISSUE_PREFIX, (topic) => {
    detailTopics.add(topic);
    return async (stale) => {
      const client = jira.client();
      const key = topic.slice(ISSUE_PREFIX.length);
      if (!client || !/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) return;
      const row = await fetchIssueDetails(client, key);
      if (stale()) return;
      issueDetails.replace(row, Date.now());
    };
  });
  sync.relate((topic) =>
    topic.startsWith('list:') || topic === topics.inbox()
      ? [...detailTopics]
      : [],
  );

  // JQL straight against Jira: online only. The results are stored as the
  // `jql` list (newest searches first, up to JQL_KEEP, so get_issue can still
  // answer for earlier results) and answered from SQLite.
  commands.handle(
    'issues.jqlSearch',
    async ({ jql, limit }): Promise<Issue[]> => {
      const client = jira.client();
      if (!client) throw new Error('Not connected to Jira.');
      if (!net.isOnline()) throw new Error(JQL_OFFLINE);
      const max = Math.min(
        JQL_MAX,
        Math.max(1, Math.floor(limit ?? JQL_LIMIT) || JQL_LIMIT),
      );
      await loadFields(client);
      let rows;
      try {
        rows = await searchJql(client, jql, max, extraIssueFields());
      } catch (error) {
        if (isOfflineError(error)) throw new Error(JQL_OFFLINE);
        const syntax = jqlSyntaxError(error);
        if (syntax) {
          throw new Error(
            `Jira didn't run that JQL: ${syntax} Check the query's syntax and field names.`,
          );
        }
        throw error;
      }
      issues.prependToList('jql', rows, JQL_KEEP);
      sync.changed([topics.list('jql')]);
      const found = issues.byKeys(rows.map((row) => row.key));
      return rows.flatMap((row) => found.get(row.key) ?? []);
    },
  );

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
      siteFields = undefined;
      issues.clear();
      issueDetails.clear();
      detailTopics.clear();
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
  app.on('browser-window-focus', refreshIfConnected);

  // Background refresh, every Settings → "Sync every" minutes.
  let every = stores.get('app.preferences').syncEveryMinutes;
  let interval = setInterval(refreshIfConnected, every * 60_000);
  powerMonitor.on('resume', () => {
    if (stores.get('app.preferences').syncOnWake) {
      setTimeout(refreshIfConnected, WAKE_DELAY);
    }
  });
  let chosenField = stores.get('app.preferences').testField;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.syncEveryMinutes !== every) {
      every = prefs.syncEveryMinutes;
      clearInterval(interval);
      interval = setInterval(refreshIfConnected, every * 60_000);
    }
    // Another field: fetch issues again so they carry it.
    if (prefs.testField !== chosenField) {
      chosenField = prefs.testField;
      if (connected) {
        void sync.refresh(assigned, { force: true });
        void sync.refresh(topics.inbox(), { force: true });
      }
    }
  });

  return {
    issues,
    issueDetails,
    worklogs,
    syncState,
    sync,
    testStepsField,
    sprintField,
    extraIssueFields,
    loadFields: async () => {
      const client = jira.client();
      if (client) await loadFields(client);
    },
    me: () => settings.get('jira.account')?.id ?? null,
    customFields: () => siteFields ?? [],
  };
}
