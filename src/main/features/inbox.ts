import { app } from 'electron';
import { normalizeInboxDisplay } from '../../shared/data/inbox';
import { keepWindow } from '../../shared/settings';
import { sameStatus } from '../../shared/rules/model';
import { topics, type Topic } from '../../shared/data/topics';
import type { AppContext } from '../core/context';
import {
  buildInbox,
  openItemEvents,
  type BuiltInbox,
  type MailInboxInput,
} from '../data/inbox';
import { textFacts } from '../rules/facts';
import type { StoredEvent } from '../db/inbox';
import type { AnalysisFeature } from './analysis';
import { createMutations, type Mutations } from '../data/mutations';
import { createMcpMutations } from '../data/mcp-mutations';
import { createRuleMutations } from '../data/rule-mutations';
import { createActivityQueries } from '../data/activity-queries';
import { workPreferences } from './calendar-feed';
import {
  createDraftMutations,
  dropForeignDrafts,
  siteIssue,
} from '../data/draft-mutations';
import { createMailMutations } from '../data/mail-mutations';
import { createRecipeMutations } from '../data/recipe-mutations';
import { createActivityRepository } from '../db/activity';
import { createWorklogDraftRepository } from '../db/worklog-drafts';
import { createConversationMutations } from '../data/conversation-mutations';
import { createIssueMutations } from '../data/issue-mutations';
import { createWorklogMutations } from '../data/worklog-mutations';
import type { Outbox } from '../sync/outbox';
import type { PendingFileStore } from '../sync/pending-files';
import { createInboxRepository, type InboxRepository } from '../db/inbox';
import {
  createMcpRequestRepository,
  type McpRequestRepository,
} from '../db/mcp-requests';
import {
  createNotificationRepository,
  type NotificationRepository,
} from '../db/notifications';
import { createRulesRepository, type RulesRepository } from '../db/rules';
import { createStatusRepository, type StatusRepository } from '../db/statuses';
import {
  BULK_FETCH_SIZE,
  chunk,
  fetchInboxActivity,
  fetchInvolvedKeys,
  searchJql,
} from '../jira';
import {
  createRulesService,
  type PendingNotification,
  type RulesService,
} from '../rules/service';
import type { IssueData } from './issues';
import type { JiraService } from './jira-connection';

/** Overlap between incremental syncs, so nothing slips through. */
const OVERLAP = 10 * 60 * 1000;
/** How often pending MCP requests past their TTL are expired. */
const REQUEST_EXPIRY_CHECK = 60 * 1000;

export interface InboxFeature {
  current: () => BuiltInbox;
  mutations: Mutations;
  inbox: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  statuses: StatusRepository;
  notifications: NotificationRepository;
  /** MCP approval requests; pending ones are "Asks first" items. */
  requests: McpRequestRepository;
  /** Set by the rules feature: shows a run's notifications. */
  setNotifier(notify: (batch: PendingNotification[]) => void): void;
  /** Shows notifications as the rules do (mail's Inbox rules). */
  notify(batch: PendingNotification[]): void;
  /** Set by mail: the threads its Inbox rules sent to Inbox. */
  setMailItems(source: () => MailInboxInput[]): void;
  /**
   * The next first (full) inbox sync applies rules without notifying (after
   * Clear data, or a longer "Keep history for").
   */
  syncQuietly(): void;
  /**
   * Drops every stored event except those of items still in Inbox (Clear
   * cache). Inbox is the user's inbox, not a cache: an open item keeps
   * its events and their rule decisions, however old, until it's cleared.
   */
  forgetClosedEvents(): void;
}

/**
 * The inbox: syncs activity on involved issues, runs the rules over
 * it (docs/rules.md), builds the inbox from what they decided and local
 * state, and keeps the dock badge to its count.
 */
export function registerInbox(
  context: AppContext,
  jira: JiraService,
  data: IssueData,
  outbox: Outbox,
  files: PendingFileStore,
  analysis: AnalysisFeature,
): InboxFeature {
  const { db, settings, stores, commands } = context;
  const { issues, worklogs, syncState, sync } = data;
  const inbox = createInboxRepository(db);
  const rules = createRulesRepository(db);
  const statuses = createStatusRepository(db);
  const notifications = createNotificationRepository(db);
  const inboxTopic = topics.inbox();
  // An expired request leaves Inbox, so windows hear about it. Deferred:
  // expiry can happen inside a read.
  const requests = createMcpRequestRepository(db, {
    onExpire: () => queueMicrotask(() => sync.changed([inboxTopic])),
  });
  requests.expire(Date.now());
  setInterval(() => requests.expire(Date.now()), REQUEST_EXPIRY_CHECK);
  let notifier: (batch: PendingNotification[]) => void = () => undefined;
  let mailItems: () => MailInboxInput[] = () => [];
  let quietNext = false;

  /**
   * Comments and mentions analysed as they're stored (docs/plans/text-
   * analysis.md › Where it's used), before the rules see them; the cache
   * keeps those read before.
   */
  const analyseTexts = (events: StoredEvent[]) => {
    const texts = events.filter(
      (e) => (e.type === 'comment' || e.type === 'mention') && e.body?.trim(),
    );
    if (texts.length === 0) return;
    const summaries = issues.byKeys([...new Set(texts.map((e) => e.issueKey))]);
    const base = analysis.context();
    for (const event of texts) {
      try {
        analysis.service.analyse('comment', event.id, {
          kind: 'comment',
          text: event.body ?? '',
          subject: summaries.get(event.issueKey)?.summary,
          sentAt: event.at,
          ...base,
          ...(event.type === 'mention' ? { addressedToMe: 'mention' } : {}),
        });
      } catch (error) {
        console.error('Could not analyse a comment:', error);
      }
    }
  };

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
    preferences: () => workPreferences(stores),
    notify: (batch) => notifier(batch),
    textOf: (ids) => {
      const vocabulary = analysis.service.vocabulary();
      return new Map(
        [...analysis.service.many('comment', ids)].map(([id, read]) => [
          id,
          textFacts(read, vocabulary),
        ]),
      );
    },
    log: context.log,
  });
  rulesService.ensureBuiltIns();
  settings.set(
    'rules.upgrades',
    rulesService.upgradeBuiltIns(settings.get('rules.upgrades') ?? []),
  );
  rulesService.backfill();

  const current = (): BuiltInbox =>
    buildInbox({
      ...rulesService.inboxInputs(),
      requests: requests.pending(),
      mail: mailItems(),
    });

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
    const prefs = stores.get('app.preferences');
    // A first sync is a rebuild: every unresolved involved issue whatever its
    // age, and resolved ones changed within the keep window, as events are
    // kept as long.
    const since = first ? Date.now() - keepWindow(prefs) : last - OVERLAP;
    await data.loadFields();
    const activity = await fetchInboxActivity(client, account.id, since, {
      extraFields: data.extraIssueFields(),
      rebuild: first,
      keepDays: prefs.keepDays,
      mentions: {
        known: new Set(issues.list('mentioned').map((issue) => issue.key)),
        richFields: data.richTextFields(),
      },
    });
    // An incremental sync sees only what changed; the whole set's keys say
    // what left it (unassigned, unwatched, done before the keep window) and
    // what joined it unchanged (watching doesn't touch `updated`), read here.
    const involved = first
      ? null
      : await fetchInvolvedKeys(client, prefs.keepDays);
    const known = issues.byKeys(involved ?? []);
    const joined = (involved ?? []).filter((key) => !known.has(key));
    const joinedRows = (
      await Promise.all(
        chunk(joined, BULK_FETCH_SIZE).map((keys) =>
          searchJql(
            client,
            `key in (${keys.join(',')})`,
            keys.length,
            data.extraIssueFields(),
          ),
        ),
      )
    ).flat();
    if (stale()) return;
    const fresh = inbox.unknownIds(activity.events.map((e) => e.id));
    // A first sync sees every involved issue: it replaces the list.
    if (first) issues.replaceList('involved', activity.issues);
    else {
      issues.addToList('involved', [...activity.issues, ...joinedRows]);
      // My work is involved too, whatever the timing of its own sync.
      if (involved) {
        issues.keep('involved', [
          ...new Set([
            ...involved,
            ...issues.list('assigned').map((issue) => issue.key),
          ]),
        ]);
      }
    }
    issues.addToList('mentioned', activity.mentioned);
    inbox.upsertEvents(activity.events);
    analyseTexts(activity.events.filter((e) => fresh.has(e.id)));
    // Issues whose details are stored keep their thread current; the rest
    // get theirs when opened or by Fetch Everything.
    for (const thread of activity.threads) {
      data.issueDetails.mergeComments(
        thread.key,
        thread.comments,
        thread.complete,
      );
    }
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
      { quiet, first },
    );
    // Pruned once rules have decided the new events: what is still in Needs
    // me keeps its events whatever their age (docs/rules.md → Retention).
    inbox.pruneEvents(
      Date.now() - keepWindow(stores.get('app.preferences')),
      openItemEvents({
        events: inbox.events(),
        levels: rules.levels(),
        states: inbox.states(),
      }),
    );
    // Analyses of comments pruned with their events.
    analysis.service.keep(
      'comment',
      inbox.events().map((e) => e.id),
    );
    keepMentioned();
    sync.changed([
      topics.rules(),
      topics.notifications(),
      topics.list('mentioned'),
    ]);
  });

  /**
   * The `mentioned` set holds the issues with a stored mention of the user
   * by someone else within the keep window (docs/data-layer.md → Issue sets).
   */
  const keepMentioned = () => {
    const after = Date.now() - keepWindow(stores.get('app.preferences'));
    const keys = [
      ...new Set(
        inbox
          .events()
          .filter((e) => e.type === 'mention' && !e.self && e.at >= after)
          .sort((a, b) => b.at - a.at)
          .map((e) => e.issueKey),
      ),
    ];
    const stored = issues.byKeys(keys);
    issues.keep(
      'mentioned',
      keys.filter((key) => stored.has(key)),
    );
  };

  // The inbox is computed from these topics too.
  sync.relate((topic: Topic) =>
    topic === topics.list('assigned') || topic.startsWith('worklogs:')
      ? [inboxTopic]
      : topic === topics.rules()
        ? [inboxTopic]
        : [],
  );

  // Inbox never expires: its items' issues stay stored (a list of their
  // own) whatever the other lists let go, and rules keep seeing them.
  let held: string | undefined;
  const holdItemIssues = (built: BuiltInbox) => {
    const keys = [
      ...new Set(
        [...built.items, ...built.snoozed].flatMap((item) =>
          item.issue ? [item.issue.key] : [],
        ),
      ),
    ];
    if (keys.join() === held) return;
    held = keys.join();
    issues.keep('needs-me', keys);
  };

  // Dock / taskbar badge: Inbox items (all, or only unread, per
  // Settings → Dock badge), never all open issues.
  let visible = '';
  const refreshBadge = () => {
    const built = current();
    holdItemIssues(built);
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
  let keepDays = stores.get('app.preferences').keepDays;
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const prefs = stores.get('app.preferences');
    if (prefs.dockBadge !== badge) {
      badge = prefs.dockBadge;
      refreshBadge();
    }
    if (prefs.keepDays !== keepDays) {
      const longer = prefs.keepDays > keepDays;
      keepDays = prefs.keepDays;
      void sync.refresh(topics.list('assigned'), { force: true });
      // Longer: a full, quiet re-sync reads the older issues and events,
      // once any sync running with the old window has finished (it would
      // mark the topic synced again). Shorter: the next prune lets go.
      if (longer) {
        void sync.settled(inboxTopic).then(() => {
          syncState.forget(inboxTopic);
          quietNext = true;
          return sync.refresh(inboxTopic, { force: true });
        });
      }
    }
  });

  const worklogMutations = createWorklogMutations({
    issues,
    worklogs,
    issueDetails: data.issueDetails,
    outbox,
    me: () => settings.get('jira.account') ?? null,
    stepMinutes: () => stores.get('app.preferences').worklogStepMinutes,
  });
  // The statuses an issue can be in: its transitions, then its project's.
  const knownStatuses = (key: string) => {
    const projectKey = issues.byKeys([key]).get(key)?.projectKey;
    return [
      ...(data.issueDetails.transitions(key) ?? []),
      ...statuses
        .all()
        .filter((project) => project.projectKey === projectKey)
        .flatMap((project) => project.statuses),
    ];
  };
  const mutations: Mutations = {
    ...createMutations({ inbox, current }),
    ...createRuleMutations({ rules, statuses, service: rulesService }),
    ...createIssueMutations({
      issues,
      issueLinks: data.issueLinks,
      outbox,
      me: () => settings.get('jira.account') ?? null,
      files,
      priorities: data.priorities,
      linkTypes: data.linkTypes,
      // The project's first To do status, else Jira's usual first.
      firstStatus: (projectKey) =>
        statuses
          .all()
          .find((project) => project.projectKey === projectKey)
          ?.statuses.find((status) => status.category === 'new') ?? {
          id: '',
          name: 'To Do',
          category: 'new',
        },
      pointsField: data.pointsField,
      sprintField: data.sprintField,
      sprints: data.sprints,
      startDateField: data.startDateField,
      versions: data.versions,
      issueDetails: data.issueDetails,
      statusOf: (key, statusId) =>
        knownStatuses(key).find((status) => status.id === statusId) ?? null,
    }),
    ...worklogMutations,
    ...createMcpMutations({
      mutations: () => mutations,
      commands,
      requests,
    }),
    // The Assistant's (docs/assistant.md): local only.
    ...createDraftMutations({
      drafts: createWorklogDraftRepository(context.db),
      issues,
      worklogs,
      activity: createActivityQueries({
        activity: createActivityRepository(context.db),
        issues,
        worklogs,
        syncState,
        drafts: createWorklogDraftRepository(context.db),
        repositories: () => stores.get('app.preferences').repositories,
        projects: () => stores.get('jira.projects'),
        preferences: () => stores.get('app.preferences'),
      }).activity,
      preferences: () => workPreferences(stores),
      logTime: worklogMutations.worklogAdd,
      me: () => settings.get('jira.account')?.id ?? null,
      projects: () => stores.get('jira.projects'),
    }),
    ...createRecipeMutations({ db: context.db }),
    ...createConversationMutations({ db: context.db }),
    ...createMailMutations({
      db: context.db,
      inbox,
      rules,
      issues,
      mutations: () => mutations,
      // By id, else by name (a rule that saved only the name).
      statusId: (key, to) =>
        knownStatuses(key).find((status) => sameStatus(status, to))?.id ?? null,
    }),
  };

  // Drafts of another site's issues (made before drafts kept to this
  // site's) go, once the site's projects are known, and as they change.
  const ownIssue = siteIssue(() => stores.get('jira.projects'), issues);
  const dropForeign = () => {
    if (stores.get('jira.projects').length === 0) return;
    const drafts = createWorklogDraftRepository(context.db);
    if (dropForeignDrafts(drafts, ownIssue) > 0)
      sync.changed([topics.drafts()]);
  };
  dropForeign();
  stores.subscribe((id) => {
    if (id === 'jira.projects') dropForeign();
  });

  return {
    current,
    mutations,
    inbox,
    rules,
    rulesService,
    statuses,
    notifications,
    requests,
    setNotifier(notify) {
      notifier = notify;
    },
    notify(batch) {
      notifier(batch);
    },
    setMailItems(source) {
      mailItems = source;
    },
    syncQuietly() {
      quietNext = true;
    },
    forgetClosedEvents() {
      // Every event is "old" here; levels go with deleted events (cascade).
      inbox.pruneEvents(
        Infinity,
        openItemEvents({
          events: inbox.events(),
          levels: rules.levels(),
          states: inbox.states(),
        }),
      );
    },
  };
}
