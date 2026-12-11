import { net, powerMonitor, webContents } from 'electron';
import { DATA_IPC, type TopicSyncStatus } from '../../shared/data/sync';
import { isTopic, parseTopic } from '../../shared/data/topics';

/** Sync status changes this close together reach the windows as one. */
const STATUS_BATCH_MS = 50;
import { issueUrl } from '../../shared/jira-connection';
import type { AppContext } from '../core/context';
import { errorRefs, type ErrorLog } from '../errors/log';
import {
  createIssueData,
  type IssueData,
  type IssueDataDeps,
} from '../data/issue-data';
import { onRequestPause } from '../jira/rate-limit';
import { coalesceTopics } from '../sync/announce';
import { recordTables } from '../db/tables';
import type { SyncHost } from '../sync/engine';
import { startSyncSchedule } from '../sync/schedule';
import { registerIssueDisplay } from './issue-display';
import { registerProjects } from './projects';
import { registerViewState } from './view-state';
import { errorMessage } from '../../shared/errors';

import type { JiraService } from './jira-connection';

export type { IssueData } from '../data/issue-data';

const sendToWindows = (channel: string, payload: unknown) => {
  for (const contents of webContents.getAllWebContents()) {
    if (!contents.isDestroyed()) contents.send(channel, payload);
  }
};

/**
 * Sync as the app runs it: Electron's network state, and each failure in
 * the error log until the topic syncs again. Windows hear what was written
 * by table (`announceTables`), not by topic.
 */
const windowsHost = (
  errors: ErrorLog,
  onStatus: (status: TopicSyncStatus) => void,
): SyncHost => ({
  online: () => net.isOnline(),
  announceStatus: (status) => {
    onStatus(status);
    const ref = errorRefs.sync(status.topic);
    if (status.state === 'error') {
      const issue = parseTopic(status.topic);
      errors.record({
        source: 'sync',
        key: issue.kind === 'issue' ? issue.key : null,
        command: status.topic,
        message: status.error ?? 'Sync with Jira failed.',
        ref,
        details: { topic: status.topic },
      });
    } else if (status.state === 'idle') errors.resolve(ref, 'succeeded');
  },
});

/**
 * What both databases write, and the sources outside them, told to every
 * window by table (`data:changed`): each re-reads what it shows that reads
 * one (a query's `reads`). Coalesced: a sync storing issue after issue would
 * keep every window re-reading. Sent on the next microtask, so the read
 * worker's connection sees what committed when windows re-read.
 */
function announceTables(
  context: AppContext,
  onAnnounce?: (changed: string[]) => void,
) {
  const announce = coalesceTopics<string>((changed) => {
    onAnnounce?.(changed);
    queueMicrotask(() => sendToWindows(DATA_IPC.changed, changed));
  });
  context.scope.add(recordTables(context.db).onWritten(announce));
  context.scope.add(recordTables(context.appDb).onWritten(announce));
}

/**
 * Issues and worklogs in the app: the data (data/issue-data.ts) with the
 * windows as its host, its schedule tied to Electron's events, and the
 * `issue.*` / `issues.*` / `sync.*` commands on it. main.ts routes the data
 * IPC to them.
 */
export function registerIssues(
  context: AppContext,
  jira: JiraService,
  /** Each `data:changed` sent to the windows (the load log). */
  onAnnounce?: (changed: string[]) => void,
  /** The offline demo's stand-in for Jira's text search (demo/remote.ts). */
  jiraText?: IssueDataDeps['jiraText'],
): IssueData {
  const { commands, stores, settings, db } = context;
  // Each topic's sync status (store `sync.status`), as the engine keeps
  // them (an issue or week that synced fine is let go; reset forgets all):
  // changes within a moment go to the windows together, so a sync of many
  // issues isn't a broadcast per issue.
  stores.define('sync.status', []);
  let pending: ReturnType<typeof setTimeout> | null = null;
  const onStatus = () => {
    pending ??= setTimeout(() => {
      pending = null;
      stores.set('sync.status', sync.status());
    }, STATUS_BATCH_MS);
  };
  context.scope.add(() => {
    if (pending) clearTimeout(pending);
  });
  // Before the lists: Triage's and the epics' read only shown projects.
  registerProjects(context);
  const { data, reads, site } = createIssueData({
    db,
    settings,
    stores,
    client: () => jira.client(),
    host: windowsHost(context.errors, onStatus),
    errors: context.errors,
    jiraText,
  });
  const { sync } = data;
  announceTables(context, onAnnounce);
  // Disconnect: what's under way writes nothing back.
  jira.onSignOut?.(() => {
    data.cache.signedOut();
    sync.reset();
  });

  commands.handle('issues.jqlSearch', ({ jql, limit }) =>
    reads.jqlSearch(jql, limit),
  );
  commands.handle('issues.lookup', ({ key, again }) =>
    reads.lookup(key, again),
  );
  // The Search page's Search Jira: a failure (offline, Jira refusing) is
  // kept on the Errors page, then thrown to the caller.
  commands.handle('search.jira', async ({ query, limit, again, typing }) => {
    // As the user types: what isn't stored yet, kept in no list.
    if (typing) {
      const issues = await reads.textSearch(query, limit);
      return { keys: issues.map((issue) => issue.key), issues };
    }
    try {
      const found = await reads.searchJira(query, limit, again);
      context.errors.resolve(errorRefs.searchJira, 'succeeded');
      return found;
    } catch (error) {
      // Kept as one entry on the Errors page, whatever the query.
      context.errors.record({
        source: 'search',
        command: 'search.jira',
        message: errorMessage(error),
        ref: errorRefs.searchJira,
      });
      throw error;
    }
  });
  commands.handle('issues.refresh', ({ key, ifStale }) =>
    reads.refreshIssue(key, { ifStale }),
  );
  commands.handle('people.search', ({ query, limit }) =>
    reads.searchPeople(query, limit),
  );
  commands.handle('issues.newDraftKey', () => reads.newDraftKey());

  commands.handle('issues.priorities', () => site.priorityChoices());
  commands.handle('issues.createOptions', (params) =>
    site.createOptions(params?.projectKey),
  );
  commands.handle('issues.sprintChoices', ({ key }) => site.sprintChoices(key));
  commands.handle('issues.versionChoices', ({ key }) =>
    site.versionChoices(key),
  );

  // ⌘R: what the window shows, read from Jira now however fresh.
  commands.handle('sync.refresh', async ({ topics }) => {
    await Promise.all(
      topics
        .filter(isTopic)
        .map((topic) => sync.refresh(topic, { force: true })),
    );
  });
  commands.handle('sync.refreshAll', async (params) => {
    const client = jira.client();
    const force = !params?.ifStale;
    await Promise.all([
      sync.refreshAll({ force }),
      client && site.loadProjects(client, { force }),
    ]);
  });

  // What failed to sync (the sidebar status's list): again now, or let go.
  commands.handle('sync.retry', ({ topic }) =>
    sync.refresh(topic, { force: true }),
  );
  commands.handle('sync.retryFailed', async () => {
    await Promise.all(
      sync.failed().map((topic) => sync.refresh(topic, { force: true })),
    );
  });
  commands.handle('sync.dismiss', ({ topic }) => {
    context.errors.resolve(errorRefs.sync(topic), 'dismissed');
    sync.dismiss(topic);
  });
  commands.handle('sync.dismissAll', () => {
    for (const topic of sync.failed()) {
      context.errors.resolve(errorRefs.sync(topic), 'dismissed');
      sync.dismiss(topic);
    }
  });

  registerIssueDisplay(context);
  registerViewState(context);

  commands.handle(
    'issues.openInBrowser',
    async ({ key, commentId }, origin) => {
      const jiraSite = settings.get('jira.site');
      if (!jiraSite) return;
      await commands.run(
        'app.openExternal',
        {
          url: issueUrl(jiraSite.url, key, commentId),
        },
        origin.window,
      );
    },
  );
  commands.handle('issues.copyKey', async ({ key }, origin) => {
    await commands.run('app.copyText', { text: key }, origin.window);
  });
  commands.handle('issues.copyLink', async ({ key, commentId }, origin) => {
    const jiraSite = settings.get('jira.site');
    if (!jiraSite) return;
    await commands.run(
      'app.copyText',
      {
        text: issueUrl(jiraSite.url, key, commentId),
      },
      origin.window,
    );
  });

  stores.define('jira.pausedUntil', null);
  const schedule = startSyncSchedule({
    sync,
    stores,
    pause: { until: () => sync.pausedUntil(), onChange: onRequestPause },
    idleMs: () => powerMonitor.getSystemIdleTime() * 1000,
  });
  context.scope.on(powerMonitor, 'resume', schedule.resumed);
  context.scope.add(schedule.stop);
  commands.handle('app.wentOnline', () => sync.wentOnline());

  return data;
}
