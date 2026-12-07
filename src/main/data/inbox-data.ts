import { createRunMade, type RunMade } from '../../shared/asking';
import { onWritten } from '../db/tables';
import { workingHoursPerDay } from '../../shared/calendar';
import { unreadCount } from '../../shared/data/inbox';
import { isoDate } from '../../shared/calendar';
import { standingReleases } from '../../shared/release-lanes';
import type { Preferences } from '../../shared/settings';
import type { CommandBus } from '../core/commands';
import type { Database } from '../db/database';
import { type InboxRepository } from '../db/inbox';
import { type ChangeSetRepository } from '../db/change-sets';
import {
  createMcpRequestRepository,
  type McpRequestRepository,
} from '../db/mcp-requests';
import { type NotificationRepository } from '../db/notifications';
import { type RulesRepository } from '../db/rules';
import type { Settings } from '../db/settings';
import { type StatusRepository } from '../db/statuses';
import {
  createRulesService,
  type PendingNotification,
  type RulesService,
} from '../rules/service';
import type { ClientSource, Stores } from '../sync/deps';
import type { Outbox } from '../sync/outbox';
import type { PendingFileStore } from '../sync/pending-files';
import { registerInboxTopic } from '../sync/topics/inbox';
import { createActivityQueries } from './activity-queries';
import type { Queries } from './queries';
import { createChangeSetMutations } from './change-set-mutations';
import { createConversationMutations } from './conversation-mutations';
import {
  createDraftMutations,
  dropForeignDrafts,
  siteIssue,
} from './draft-mutations';
import { buildInbox, openItemEvents, type BuiltInbox } from './inbox';
import type { IssueData } from './issue-data';
import { createIssueMutations } from './issue-mutations';
import { createMcpMutations } from './mcp-mutations';
import { createMutations, type Mutations } from './mutations';
import { createSkillMutations } from './skill-mutations';
import { createDecisionMutations } from './decision-mutations';
import { createTimerMutations } from './timer-mutations';
import { createPlaybookMutations } from './playbook-mutations';
import { createCaptureMutations } from './capture-mutations';
import { createErrorMutations } from './error-mutations';
import type { CaptureHub } from '../browser/capture-hub';
import type { ErrorLog } from '../errors/log';
import { createTriageMutations } from './triage-mutations';
import { createReleaseMutations } from './release-mutations';
import { createRuleMutations } from './rule-mutations';
import { createWorklogMutations } from './worklog-mutations';
import { repositoriesOf } from '../db/repositories';

/** The tables an inbox build reads that change what it holds. */
const INBOX_BUILT_FROM = [
  'inbox_events',
  'inbox_state',
  'event_levels',
  'rule_asks',
  'rule_matches',
  'rules',
  'issues',
  'worklogs',
] as const;

export interface InboxData {
  /** Inbox built now, from what's stored (writes that read it back). */
  current: () => BuiltInbox;
  /**
   * What Inbox shows, built once per change and shared by every window's
   * `inbox` read; never older than `SHOWN_FOR`.
   */
  shown: () => BuiltInbox;
  mutations: Mutations;
  inbox: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  statuses: StatusRepository;
  notifications: NotificationRepository;
  /** MCP approval requests, reviewed with the change sets, not in Inbox (query `mcpRequests`). */
  requests: McpRequestRepository;
  /** What each MCP client or the Assistant made itself (`shouldAsk`'s `ownedByRun`), approved ones too. */
  made: RunMade;
  /** Change sets proposed for review in their dialog, not Inbox (docs/plans/change-sets.md). */
  changeSets: ChangeSetRepository;
  /** Set by the rules feature: shows a run's notifications. */
  setNotifier(notify: (batch: PendingNotification[]) => void): void;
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

interface InboxDataDeps {
  db: Database;
  settings: Settings;
  stores: Stores;
  commands: CommandBus;
  client: ClientSource;
  data: IssueData;
  outbox: Outbox;
  files: PendingFileStore;
  /** The preferences with the calendar feed's days off added. */
  preferences: () => Preferences;
  /** Inbox's items were read again: whatever shows their count follows. */
  onItems: (built: BuiltInbox) => void;
  /** Main's time on each rules run, for the load log. */
  timed?: (name: string, ms: number) => void;
  /** The browser bridge's captures (the app's), and telling of a change. */
  captures: CaptureHub;
  /** The error log: what the sync records, and the Errors page's deletes. */
  errors: Pick<
    ErrorLog,
    'repository' | 'changed' | 'record' | 'resolve' | 'recovered'
  >;
}

/** What the dock's or taskbar's badge says: Inbox items, never all open issues. */
export const badgeCount = (
  built: Pick<BuiltInbox, 'items'>,
  badge: Preferences['dockBadge'],
) =>
  badge === 'off'
    ? 0
    : badge === 'unread'
      ? unreadCount(built.items)
      : built.items.length;

/**
 * Inbox's data with no window: its sync, the rules over it, what it holds
 * stored, and every mutation, each named write in one registry.
 */
/**
 * How long a built Inbox is shared between windows' reads: enough for one
 * broadcast's re-reads in every window, short enough that a write nobody
 * announced (a seed, a rule's asks written after Inbox was built) shows at
 * the next read, as when each read built its own.
 */
export const SHOWN_FOR = 1_000;

export function createInboxData(deps: InboxDataDeps): InboxData & {
  /** Reads the items again; true when what Inbox shows moved. */
  refreshItems(): boolean;
} {
  const { db, settings, stores, data, onItems } = deps;
  const { issues, worklogs, syncState } = data;
  const repositories = repositoriesOf(db);
  const { inbox, rules, statuses, notifications, changeSets } = repositories;
  // An expired request leaves the review: windows hear `mcp_requests`
  // written, as for any write.
  const requests = createMcpRequestRepository(db);
  requests.expire(Date.now());
  const made = createRunMade();
  let notifier: (batch: PendingNotification[]) => void = () => undefined;

  // The Activity page's reads, as drafts and the standup rule read them.
  const activity = createActivityQueries({
    activity: repositories.activity,
    issues,
    worklogs,
    syncState,
    drafts: repositories.worklogDrafts,
    repositories: () => stores.get('app.preferences').repositories,
    projects: () => stores.get('jira.projects'),
    preferences: () => stores.get('app.preferences'),
    calendar: deps.preferences,
    me: () => settings.get('jira.account')?.id ?? null,
  });

  const rulesService = createRulesService({
    timed: deps.timed,
    db,
    rules,
    inbox,
    issues,
    worklogs,
    workedOn: repositories.workedOn,
    syncState,
    notifications,
    me: () => settings.get('jira.account')?.id ?? null,
    testField: () => data.testStepsField(),
    preferences: deps.preferences,
    notify: (batch) => notifier(batch),
    standup: (date) => activity.standup({ date }).data,
    // As query `releases` has them: those left behind marked.
    releases: () =>
      standingReleases(
        settings.get('jira.versions') ?? {},
        settings.get('jira.releasedVersions') ?? {},
        isoDate(new Date()),
      ),
  });
  rulesService.ensureBuiltIns();
  settings.set(
    'rules.upgrades',
    rulesService.upgradeBuiltIns(settings.get('rules.upgrades') ?? []),
  );
  rulesService.backfill();

  const current = (): BuiltInbox => buildInbox(rulesService.inboxInputs());

  const { syncQuietly } = registerInboxTopic({
    client: deps.client,
    settings,
    stores,
    data,
    inbox,
    rules,
    rulesService,
    workedOn: repositories.workedOn,
    errors: deps.errors,
  });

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
    // A list like any other: whoever reads it hears it changed.
  };

  // Built once per broadcast and shared by every window's read, instead of
  // once per read: a build parses every stored event. Only reads fill it:
  // they come after every listener of the change has written, where
  // `refreshItems` runs among them.
  // `data_version` moves when another connection commits (a test's seed),
  // which no announcement covers: then it's built again too.
  const dataVersion = db.prepare('PRAGMA data_version');
  const version = () =>
    (dataVersion.get() as { data_version: number }).data_version;
  let latest: { built: BuiltInbox; at: number; version: number } | null = null;
  const shown = () => {
    const now = version();
    if (
      latest &&
      latest.version === now &&
      Date.now() - latest.at < SHOWN_FOR
    ) {
      return latest.built;
    }
    const built = current();
    latest = { built, at: Date.now(), version: now };
    return built;
  };

  let visible = '';
  const refreshItems = () => {
    const built = current();
    holdItemIssues(built);
    onItems(built);
    const before = visible;
    visible = built.items.map((item) => item.id).join();
    return visible !== before;
  };
  // Any write may be what an item shows: built again at the next read.
  onWritten(db, null, () => {
    latest = null;
  });
  // What the inbox is built from changed (its events, its state, the
  // rules and what they decided, the issues, the worklogs): its items now.
  // After the line above. Not `sync_state` or the settings, which every
  // sync writes: a build reads every stored event.
  onWritten(db, INBOX_BUILT_FROM, () => void refreshItems());
  refreshItems();

  const mutations = allMutations(deps, {
    inbox,
    rules,
    statuses,
    requests,
    made,
    changeSets,
    rulesService,
    current,
    activity: activity.activity,
  });

  // Drafts of another site's issues (made before drafts kept to this
  // site's) go, once the site's projects are known, and as they change.
  const ownIssue = siteIssue(() => stores.get('jira.projects'), issues);
  const dropForeign = () => {
    if (stores.get('jira.projects').length === 0) return;
    dropForeignDrafts(repositoriesOf(db).worklogDrafts, ownIssue);
  };
  dropForeign();
  stores.subscribe((id) => {
    if (id === 'jira.projects') dropForeign();
  });

  return {
    current,
    shown,
    mutations,
    inbox,
    rules,
    rulesService,
    statuses,
    notifications,
    requests,
    made,
    changeSets,
    refreshItems,
    setNotifier(notify) {
      notifier = notify;
    },
    syncQuietly,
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

/** Every named write, whatever it writes to. */
function allMutations(
  {
    db,
    settings,
    stores,
    commands,
    data,
    outbox,
    files,
    ...deps
  }: InboxDataDeps,
  {
    inbox,
    rules,
    statuses,
    requests,
    made,
    changeSets,
    rulesService,
    current,
    activity,
  }: {
    inbox: InboxRepository;
    rules: RulesRepository;
    statuses: StatusRepository;
    requests: McpRequestRepository;
    made: RunMade;
    changeSets: ChangeSetRepository;
    rulesService: RulesService;
    current: () => BuiltInbox;
    /** The Activity page's read: the signals drafts are made from. */
    activity: Queries['activity'];
  },
) {
  const { issues, worklogs } = data;
  const worklogMutations = createWorklogMutations({
    issues,
    worklogs,
    issueDetails: data.issueDetails,
    outbox,
    me: () => settings.get('jira.account') ?? null,
    stepMinutes: () => stores.get('app.preferences').worklogStepMinutes,
    workdaySeconds: () =>
      workingHoursPerDay(stores.get('app.preferences')) * 3600,
  });
  const mutations: Mutations = {
    ...createMutations({ inbox, current }),
    ...createRuleMutations({ rules, statuses, service: rulesService }),
    ...createIssueMutations({
      issues,
      issueLinks: data.issueLinks,
      outbox,
      me: () => settings.get('jira.account') ?? null,
      person: data.person,
      files,
      priorities: data.priorities,
      linkTypes: data.linkTypes,
      defaultAssignee: data.defaultAssignee,
      // The project's first To do status, else Jira's usual first.
      firstStatus: (projectKey) =>
        statuses.firstNew(projectKey) ?? {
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
      statusOf: (key, statusId) => {
        const projectKey = issues.byKeys([key]).get(key)?.projectKey;
        const known = [
          // By id, from whichever status they were read.
          ...(data.issueDetails
            .transitionSet(key)
            ?.moves.map((move) => move.to) ?? []),
          ...statuses
            .all()
            .filter((project) => project.projectKey === projectKey)
            .flatMap((project) => project.statuses),
        ];
        return known.find((status) => status.id === statusId) ?? null;
      },
    }),
    ...worklogMutations,
    ...createMcpMutations({
      mutations: () => mutations,
      commands,
      requests,
      onApproved: (id) => made.approved(id),
    }),
    ...createChangeSetMutations({ changeSets, mutations: () => mutations }),
    // The Assistant's (docs/assistant.md): local only.
    ...createDraftMutations({
      drafts: repositoriesOf(db).worklogDrafts,
      issues,
      worklogs,
      activity,
      preferences: deps.preferences,
      logTime: worklogMutations.worklogAdd,
      me: () => settings.get('jira.account')?.id ?? null,
      projects: () => stores.get('jira.projects'),
      timers: repositoriesOf(db).timers,
    }),
    ...createSkillMutations({ db }),
    ...createConversationMutations({ db }),
    // Triage's dismissed suggestions (docs/plans/triage-suggestions.md).
    ...createTriageMutations({ triage: repositoriesOf(db).triage }),
    // An epic's decision record (docs/plans/decision-record.md): local only.
    ...createDecisionMutations({
      decisions: repositoriesOf(db).decisions,
      comment: (key, id) =>
        data.issueDetails.comments(key).find((one) => one.id === id) ?? null,
    }),
    // Captures (docs/plans/browser-bridge.md › Captures): local files.
    ...createCaptureMutations({
      captures: deps.captures.store,
      changed: deps.captures.changed,
    }),
    // The error log (docs/data-layer.md › Error log): local only.
    ...createErrorMutations({ errors: deps.errors }),
    // Playbooks (docs/plans/playbooks.md › Playbooks): local only.
    ...createPlaybookMutations({
      read: () => settings.get('playbooks'),
      write: (playbooks) => settings.set('playbooks', playbooks),
    }),
    // Timers (docs/plans/playbooks.md › Timers): local only.
    ...createTimerMutations({ timers: repositoriesOf(db).timers }),
    // A release's notes as edited here (release readiness): local only.
    ...createReleaseMutations({
      notes: repositoriesOf(db).releaseNotes,
    }),
  };
  return mutations;
}
