import { app } from 'electron';
import { normalizeInboxDisplay } from '../../shared/data/inbox';
import { topics } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import {
  badgeCount,
  createInboxData,
  type InboxData,
} from '../data/inbox-data';
import type { Outbox } from '../sync/outbox';
import type { PendingFileStore } from '../sync/pending-files';
import { workPreferences } from './calendar-feed';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

export type InboxFeature = InboxData;

/** How often pending MCP requests past their TTL are expired. */
const REQUEST_EXPIRY_CHECK = 60 * 1000;

/**
 * The inbox in the app: its data (data/inbox-data.ts), the dock badge kept
 * to its count (per Settings → Dock badge), and the timers time alone moves.
 */
export function registerInbox(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
  outbox: Outbox,
  files: PendingFileStore,
  /** Main's time on each rules run, for the load log. */
  timed?: (name: string, ms: number) => void,
): InboxFeature {
  const { db, settings, stores, commands } = context;
  const { sync } = data;
  const inbox = createInboxData({
    db,
    settings,
    stores,
    commands,
    client: () => jira.client(),
    data,
    outbox,
    files,
    timed,
    captures: context.captures,
    errors: context.errors,
    preferences: () => workPreferences(stores),
    onItems: (built) =>
      app.setBadgeCount(
        badgeCount(built, stores.get('app.preferences').dockBadge),
      ),
  });

  context.scope.interval(
    () => inbox.requests.expire(Date.now()),
    REQUEST_EXPIRY_CHECK,
  );
  // Snoozes run out with time alone: re-announce the inbox when they do.
  context.scope.interval(() => {
    if (inbox.refreshItems()) sync.changed([topics.inbox()]);
  }, 60_000);

  stores.define(
    'inbox.display',
    normalizeInboxDisplay(settings.get('inbox.display')),
  );
  commands.handle('inbox.setDisplay', ({ change }) => {
    const display = normalizeInboxDisplay({
      ...stores.get('inbox.display'),
      ...change,
    });
    settings.set('inbox.display', display);
    stores.set('inbox.display', display);
  });

  let badge = stores.get('app.preferences').dockBadge;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = stores.get('app.preferences').dockBadge;
    if (next === badge) return;
    badge = next;
    inbox.refreshItems();
  });

  return inbox;
}
