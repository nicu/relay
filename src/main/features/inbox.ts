import { app } from 'electron';
import { normalizeInboxDisplay } from '../../shared/data/inbox';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import { buildInbox, type BuiltInbox } from '../data/inbox';
import { createMutations, type Mutations } from '../data/mutations';
import { createRuleMutations } from '../data/rule-mutations';
import { createInboxRepository, type InboxRepository } from '../db/inbox';
import {
  createNotificationRepository,
  type NotificationRepository,
} from '../db/notifications';
import { createRulesRepository, type RulesRepository } from '../db/rules';
import { createStatusRepository, type StatusRepository } from '../db/statuses';
import { fetchInboxActivity } from '../jira';
import {
  createRulesService,
  type PendingNotification,
  type RulesService,
} from '../rules/service';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

const DAY = 24 * 60 * 60 * 1000;
/** How far back the first sync looks. */
const FIRST_SYNC = 7 * DAY;
/** Events kept locally. */
const KEEP = 30 * DAY;
/** Overlap between incremental syncs, so nothing slips through. */
const OVERLAP = 10 * 60 * 1000;

export interface InboxFeature {
  current: () => BuiltInbox;
  mutations: Mutations;
  inbox: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  statuses: StatusRepository;
  notifications: NotificationRepository;
  /** Set by the rules feature: shows a run's notifications. */
  setNotifier(notify: (batch: PendingNotification[]) => void): void;
  /**
   * The next first (full) inbox sync applies rules without notifying (after
   * Clear cache, or a change to "Include issues I'm watching").
   */
  syncQuietly(): void;
}

/**
 * The Needs me inbox: syncs activity on involved issues, runs the rules over
 * it (docs/rules.md), builds the inbox from what they decided and local
 * state, and keeps the dock badge to its count.
 */
export function registerInbox(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
): InboxFeature {
  const { db, settings, stores, commands } = context;
  const { issues, worklogs, syncState, sync } = data;
  const inbox = createInboxRepository(db);
  const rules = createRulesRepository(db);
  const statuses = createStatusRepository(db);
  const notifications = createNotificationRepository(db);
  const inboxTopic = topics.inbox();
  let notifier: (batch: PendingNotification[]) => void = () => undefined;
  let quietNext = false;

  const rulesService = createRulesService({
    db,
    rules,
    inbox,
    issues,
    worklogs,
    syncState,
    notifications,
    me: () => settings.get('jira.account')?.id ?? null,
    testField: () => data.testStepsField(),
    preferences: () => stores.get('app.preferences'),
    notify: (batch) => notifier(batch),
  });
  rulesService.ensureBuiltIns();
  rulesService.backfill();

  const current = (): BuiltInbox => {
    const events = inbox.events();
    const matches = rules.matches().filter((m) => m.active);
    const asks = rules.asks().filter((a) => a.resolvedAt === null);
    const keys = [
      ...events.map((e) => e.issueKey),
      ...matches.map((m) => m.subject),
      ...asks.map((a) => a.issueKey),
    ];
    return buildInbox({
      events,
      levels: rules.levels(),
      states: inbox.states(),
      issues: issues.byKeys(keys),
      rules: rules.list(),
      matches,
      asks,
      logged: rulesService.dayInputs().logged,
      now: Date.now(),
    });
  };

  sync.register(inboxTopic, async (stale) => {
    const client = jira.client();
    const account = settings.get('jira.account');
    if (!client || !account) {
      // Marked synced anyway: the quiet sync is over, don't silence the next.
      quietNext = false;
      return;
    }
    const last = syncState.get(inboxTopic).lastSyncedAt;
    const first = last === null;
    const since = first ? Date.now() - FIRST_SYNC : last - OVERLAP;
    const testField = data.testStepsField();
    const activity = await fetchInboxActivity(client, account.id, since, {
      extraFields: testField ? [testField] : [],
      includeWatching: stores.get('app.preferences').includeWatching,
    });
    if (stale()) return;
    const fresh = inbox.unknownIds(activity.events.map((e) => e.id));
    // A first sync sees every involved issue: it replaces the list, so issues
    // no longer involved (watching turned off) drop out.
    if (first) issues.replaceList('involved', activity.issues);
    else issues.addToList('involved', activity.issues);
    inbox.upsertEvents(activity.events);
    inbox.pruneEvents(Date.now() - KEEP);
    // State and day rules read these; keep them current alongside.
    await Promise.all([
      sync.refresh(topics.list('assigned')),
      ...rulesService
        .checkedWeeks()
        .map((week) => sync.refresh(topics.worklogs(week))),
    ]);
    if (stale()) return;
    // Only a first sync can be quiet: a flag left by a sync that failed or
    // went offline never silences a later incremental one.
    const quiet = quietNext && first;
    quietNext = false;
    rulesService.afterSync(
      activity.events.filter((e) => fresh.has(e.id)),
      { quiet },
    );
    sync.changed([topics.rules(), topics.notifications()]);
  });

  // The inbox is computed from these topics too.
  sync.relate((topic: Topic) =>
    topic === topics.list('assigned') || topic.startsWith('worklogs:')
      ? [inboxTopic]
      : topic === topics.rules()
        ? [inboxTopic]
        : [],
  );

  // Dock / taskbar badge: Needs me items (all, or only unread, per
  // Settings → Dock badge), never all open issues.
  let visible = '';
  const refreshBadge = () => {
    const built = current();
    const badge = stores.get('app.preferences').dockBadge;
    app.setBadgeCount(
      badge === 'off'
        ? 0
        : badge === 'unread'
          ? built.items.filter((item) => item.unread).length
          : built.items.length,
    );
    visible = built.items.map((item) => item.id).join();
  };
  sync.onChanged((changed) => {
    if (changed.includes(inboxTopic)) refreshBadge();
  });
  refreshBadge();
  // Snoozes run out with time alone: re-announce the inbox when they do.
  setInterval(() => {
    const before = visible;
    refreshBadge();
    if (visible !== before) sync.changed([inboxTopic]);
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
  let watching = stores.get('app.preferences').includeWatching;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.dockBadge !== badge) {
      badge = prefs.dockBadge;
      refreshBadge();
    }
    if (prefs.includeWatching !== watching) {
      watching = prefs.includeWatching;
      // A full, quiet re-sync with the new query, once any sync running with
      // the old one has finished (it would mark the topic synced again).
      void sync.settled(inboxTopic).then(() => {
        syncState.forget(inboxTopic);
        quietNext = true;
        return sync.refresh(inboxTopic, { force: true });
      });
    }
  });

  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status !== 'connected') {
      inbox.clear();
      rules.clear();
      statuses.clear();
      notifications.clear();
      refreshBadge();
    }
  });

  return {
    current,
    mutations: {
      ...createMutations({ inbox, current }),
      ...createRuleMutations({ rules, statuses, service: rulesService }),
    },
    inbox,
    rules,
    rulesService,
    statuses,
    notifications,
    setNotifier(notify) {
      notifier = notify;
    },
    syncQuietly() {
      quietNext = true;
    },
  };
}
