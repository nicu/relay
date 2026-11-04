import { unreadCount } from '../../shared/data/inbox';
import { topics } from '../../shared/data/topics';
import type { Preferences } from '../../shared/settings';
import type { CommandBus } from '../core/commands';
import type { Database } from '../db/database';
import { createActivityRepository } from '../db/activity';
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
import { createKnowledgeRepository } from '../db/knowledge';
import { createKnowledgeMutations } from './knowledge-mutations';
import { createMutations, type Mutations } from './mutations';
import { createRecipeMutations } from './recipe-mutations';
import { createRuleMutations } from './rule-mutations';
import { createWorklogMutations } from './worklog-mutations';

export interface InboxData {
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
  /** Rebuilds product knowledge after a correction (features/knowledge.ts). */
  knowledgeReindex?: () => void;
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
  // An expired request leaves Inbox, so windows hear about it. Deferred:
  // expiry can happen inside a read.
  const requests = createMcpRequestRepository(db, {
    onExpire: () => queueMicrotask(() => sync.changed([inboxTopic])),
  });
  requests.expire(Date.now());
  let notifier: (batch: PendingNotification[]) => void = () => undefined;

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
    preferences: deps.preferences,
    notify: (batch) => notifier(batch),
  });
  rulesService.ensureBuiltIns();
  settings.set(
    'rules.upgrades',
    rulesService.upgradeBuiltIns(settings.get('rules.upgrades') ?? []),
  );
  rulesService.backfill();

  const current = (): BuiltInbox =>
    buildInbox({ ...rulesService.inboxInputs(), requests: requests.pending() });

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
    if (changed.includes(inboxTopic)) refreshItems();
  });
  refreshItems();

  const mutations = allMutations(deps, {
    inbox,
    rules,
    statuses,
    requests,
    rulesService,
    current,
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
    mutations,
    inbox,
    rules,
    rulesService,
    statuses,
    notifications,
    requests,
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
    rulesService,
    current,
  }: {
    inbox: InboxRepository;
    rules: RulesRepository;
    statuses: StatusRepository;
    requests: McpRequestRepository;
    rulesService: RulesService;
    current: () => BuiltInbox;
  },
) {
  const { issues, worklogs, syncState } = data;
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
    // The Assistant's (docs/assistant.md): local only.
    ...createDraftMutations({
      drafts: createWorklogDraftRepository(db),
      issues,
      worklogs,
      activity: createActivityQueries({
        activity: createActivityRepository(db),
        issues,
        worklogs,
        syncState,
        drafts: createWorklogDraftRepository(db),
        repositories: () => stores.get('app.preferences').repositories,
        projects: () => stores.get('jira.projects'),
        preferences: () => stores.get('app.preferences'),
      }).activity,
      preferences: deps.preferences,
      logTime: worklogMutations.worklogAdd,
      me: () => settings.get('jira.account')?.id ?? null,
      projects: () => stores.get('jira.projects'),
    }),
    ...createRecipeMutations({ db }),
    ...createConversationMutations({ db }),
    ...createKnowledgeMutations({
      repository: createKnowledgeRepository(db),
      // By name, as everything else runs it; a failed index shows in
      // `knowledge.status`, not as a failed correction.
      reindex:
        deps.knowledgeReindex ??
        (() =>
          void commands.run('knowledge.reindex', undefined).catch(() => {})),
      now: () => Date.now(),
      me: () => settings.get('jira.account')?.id ?? 'me',
      newId: () => crypto.randomUUID(),
    }),
  };
  return mutations;
}
