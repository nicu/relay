import { randomUUID } from 'node:crypto';
import { unreadCount } from '../../shared/data/inbox';
import { topics } from '../../shared/data/topics';
import type { Preferences } from '../../shared/settings';
import type { CommandBus } from '../core/commands';
import type { Database } from '../db/database';
import { createActivityRepository } from '../db/activity';
import { createInboxRepository, type InboxRepository } from '../db/inbox';
import {
  createChangeSetRepository,
  type ChangeSetRepository,
} from '../db/change-sets';
import {
  createMcpRequestRepository,
  type McpRequestRepository,
} from '../db/mcp-requests';
import {
  createNotificationRepository,
  type NotificationRepository,
} from '../db/notifications';
import { createRulesRepository, type RulesRepository } from '../db/rules';
import type { Settings } from '../db/settings';
import { createStatusRepository, type StatusRepository } from '../db/statuses';
import { createWorklogDraftRepository } from '../db/worklog-drafts';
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
import { createTriageMutations } from './triage-mutations';
import { createWaitingReader, type WaitingReader } from './waiting';
import { createTriageRepository } from '../db/triage';
import { workContext } from '../rules/facts';
import type { AuthorLastCommit } from '../../shared/knowledge/api';
import { createReleaseMutations } from './release-mutations';
import { createRuleEvidence } from '../rules/evidence';
import { createKnowledgeRepository } from '../db/knowledge';
import { createReleaseNotesRepository } from '../db/release-notes';
import { createDocMutations } from './doc-mutations';
import { createDecisionRepository } from '../db/decisions';
import { createEvidenceRepository } from '../db/evidence';
import { createEvidenceMutations } from './evidence-mutations';
import { createDocRepository } from '../db/docs';
import { createRuleMutations } from './rule-mutations';
import { createWorklogMutations } from './worklog-mutations';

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
  /**
   * Each bug's possible regressions, as rules read them (Possible
   * regression): kept fresh by the evidence feature, from product knowledge.
   */
  regressions: {
    get(): ReadonlyMap<string, readonly string[]>;
    set(next: ReadonlyMap<string, readonly string[]>): void;
  };
  /**
   * Whom stored issues wait on (Inbox's Quiet reviewer; shared/waiting.ts),
   * as rules read it.
   */
  waiting: WaitingReader;
  /** Where the waiting read finds people's last commits (product knowledge). */
  setCommitSource(read: () => readonly AuthorLastCommit[]): void;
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
  const { issues, worklogs, syncState, sync } = data;
  const inbox = createInboxRepository(db);
  const rules = createRulesRepository(db);
  const statuses = createStatusRepository(db);
  const notifications = createNotificationRepository(db);
  const inboxTopic = topics.inbox();
  // An expired request leaves the review, so windows hear about it.
  // Deferred: expiry can happen inside a read.
  const requests = createMcpRequestRepository(db, {
    onExpire: () => queueMicrotask(() => sync.changed([topics.requests()])),
  });
  requests.expire(Date.now());
  const changeSets = createChangeSetRepository(db);
  let notifier: (batch: PendingNotification[]) => void = () => undefined;

  // The Activity page's reads, as drafts and the standup rule read them.
  const activity = createActivityQueries({
    activity: createActivityRepository(db),
    issues,
    worklogs,
    syncState,
    drafts: createWorklogDraftRepository(db),
    repositories: () => stores.get('app.preferences').repositories,
    projects: () => stores.get('jira.projects'),
    preferences: () => stores.get('app.preferences'),
    calendar: deps.preferences,
    me: () => settings.get('jira.account')?.id ?? null,
  });

  let regressionsNow: ReadonlyMap<string, readonly string[]> = new Map();
  const regressions: InboxData['regressions'] = {
    get: () => regressionsNow,
    set: (next) => {
      regressionsNow = next;
    },
  };
  // Whom issues wait on, and how quiet those people have been.
  let commitSource: () => readonly AuthorLastCommit[] = () => [];
  const waiting = createWaitingReader({
    triage: createTriageRepository(db),
    issues,
    inbox,
    people: () => data.people(),
    me: () => settings.get('jira.account')?.id ?? null,
    calendar: () => workContext(deps.preferences()).calendar,
    now: () => Date.now(),
    commits: () => commitSource(),
  });

  const rulesService = createRulesService({
    waiting: (keys) =>
      new Map(
        [...waiting(keys)].map(([key, one]) => [
          key,
          { name: one.person.name, quietDays: one.quietDays },
        ]),
      ),
    db,
    rules,
    inbox,
    issues,
    worklogs,
    syncState,
    notifications,
    me: () => settings.get('jira.account')?.id ?? null,
    testField: () => data.testStepsField(),
    preferences: deps.preferences,
    notify: (batch) => notifier(batch),
    standup: (date) => activity.standup({ date }).data,
    regressions: regressions.get,
    // Git and releases (release readiness): the git rule conditions.
    gitEvidence: createRuleEvidence(createKnowledgeRepository(db)),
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
  sync.onChanged((changed) => {
    // Any change may be what an item shows: built again at the next read.
    latest = null;
    if (changed.includes(inboxTopic)) refreshItems();
  });
  refreshItems();

  const mutations = allMutations(deps, {
    inbox,
    rules,
    statuses,
    requests,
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
    const drafts = createWorklogDraftRepository(db);
    if (dropForeignDrafts(drafts, ownIssue) > 0)
      sync.changed([topics.drafts()]);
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
    changeSets,
    refreshItems,
    setNotifier(notify) {
      notifier = notify;
    },
    waiting,
    setCommitSource(read) {
      commitSource = read;
    },
    syncQuietly,
    regressions,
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
    changeSets,
    rulesService,
    current,
    activity,
  }: {
    inbox: InboxRepository;
    rules: RulesRepository;
    statuses: StatusRepository;
    requests: McpRequestRepository;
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
          ...(data.issueDetails.transitions(key) ?? []),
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
    }),
    ...createChangeSetMutations({ changeSets, mutations: () => mutations }),
    // The Assistant's (docs/assistant.md): local only.
    ...createDraftMutations({
      drafts: createWorklogDraftRepository(db),
      issues,
      worklogs,
      activity,
      preferences: deps.preferences,
      logTime: worklogMutations.worklogAdd,
      me: () => settings.get('jira.account')?.id ?? null,
      projects: () => stores.get('jira.projects'),
    }),
    ...createSkillMutations({ db }),
    ...createConversationMutations({ db }),
    ...createDocMutations({
      docs: createDocRepository(db),
      newId: () => randomUUID(),
      now: () => Date.now(),
    }),
    // Triage's dismissed suggestions (docs/plans/triage-suggestions.md).
    ...createTriageMutations({ triage: createTriageRepository(db) }),
    // An epic's decision record (docs/plans/decision-record.md): local only.
    ...createDecisionMutations({
      decisions: createDecisionRepository(db),
      comment: (key, id) =>
        data.issueDetails.comments(key).find((one) => one.id === id) ?? null,
    }),
    // Evidence turned down (docs/plans/product-knowledge.md › 10): local only.
    ...createEvidenceMutations({ evidence: createEvidenceRepository(db) }),
    // A release's notes as edited here (release readiness): local only.
    ...createReleaseMutations({
      notes: createReleaseNotesRepository(db),
    }),
  };
  return mutations;
}
