import { app } from 'electron';
import { addDays, isoDate, startOfWeek } from '../../shared/calendar';
import { normalizeInboxDisplay } from '../../shared/data/inbox';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import { buildInbox, type BuiltInbox } from '../data/inbox';
import { createMutations, type Mutations } from '../data/mutations';
import { createInboxRepository } from '../db/inbox';
import { fetchInboxActivity } from '../jira';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

const DAY = 24 * 60 * 60 * 1000;
/** How far back the first sync looks. */
const FIRST_SYNC = 7 * DAY;
/** Events kept locally. */
const KEEP = 30 * DAY;
/** Overlap between incremental syncs, so nothing slips through. */
const OVERLAP = 10 * 60 * 1000;

/**
 * The Needs me inbox: syncs activity on involved issues, builds the inbox
 * from events, checks and local state, keeps the dock badge to its count.
 */
export function registerInbox(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
): { current: () => BuiltInbox; mutations: Mutations } {
  const { db, settings, stores, commands } = context;
  const { issues, worklogs, syncState, sync } = data;
  const inbox = createInboxRepository(db);
  const inboxTopic = topics.inbox();

  // Weeks covering the days the "under 6h" check looks at.
  const checkedWeeks = () => {
    const today = isoDate(new Date());
    return [...new Set([startOfWeek(today), startOfWeek(addDays(today, -7))])];
  };

  const current = (): BuiltInbox => {
    const events = inbox.events();
    const syncedDays = new Set<string>();
    const logs = checkedWeeks().flatMap((week) => {
      if (syncState.get(topics.worklogs(week)).lastSyncedAt !== null) {
        for (let i = 0; i < 7; i++) syncedDays.add(addDays(week, i));
      }
      return worklogs.week(week);
    });
    return buildInbox({
      events,
      states: inbox.states(),
      issues: issues.byKeys(events.map((e) => e.issueKey)),
      assigned: issues.listWithRaw('assigned'),
      worklogs: logs,
      syncedDays,
      testStepsField: data.testStepsField(),
      now: Date.now(),
    });
  };

  sync.register(inboxTopic, async () => {
    const client = jira.client();
    const account = settings.get('jira.account');
    if (!client || !account) return;
    const last = syncState.get(inboxTopic).lastSyncedAt;
    const since = last ? last - OVERLAP : Date.now() - FIRST_SYNC;
    const activity = await fetchInboxActivity(client, account.id, since);
    issues.addToList('involved', activity.issues);
    inbox.upsertEvents(activity.events);
    inbox.pruneEvents(Date.now() - KEEP);
    // The checks read these; keep them current alongside.
    await Promise.all([
      sync.refresh(topics.list('assigned')),
      ...checkedWeeks().map((week) => sync.refresh(topics.worklogs(week))),
    ]);
  });

  // The inbox is computed from these topics too.
  sync.relate((topic: Topic) =>
    topic === topics.list('assigned') || topic.startsWith('worklogs:')
      ? [inboxTopic]
      : [],
  );

  // Dock / taskbar badge: Needs me items only, never all open issues.
  let visible = '';
  const refreshBadge = () => {
    const built = current();
    app.setBadgeCount(built.items.length);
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

  stores.subscribe((id, value) => {
    if (id !== 'jira.connection') return;
    if ((value as { status: string }).status !== 'connected') {
      inbox.clear();
      refreshBadge();
    }
  });

  return { current, mutations: createMutations({ inbox, current }) };
}
