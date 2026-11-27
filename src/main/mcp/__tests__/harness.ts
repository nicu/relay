import type { InboxItem } from '../../../shared/data/inbox';
import type { Standup } from '../../../shared/standup';
import { testDatabase } from '../../../test/db';
import { MockIssueRow } from '../../../test/rows';
import { createIssueMutations } from '../../data/issue-mutations';
import { createMcpMutations } from '../../data/mcp-mutations';
import { createRunMade } from '../../../shared/asking';
import type { Mutations } from '../../data/mutations';
import { createQueries, type Queries } from '../../data/queries';
import { NOT_WORKED_ON, type WorkedOn } from '../../../shared/worked-on';
import { createRuleMutations } from '../../data/rule-mutations';
import { createWorklogMutations } from '../../data/worklog-mutations';
import { createInboxRepository } from '../../db/inbox';
import {
  createIssueDetailsRepository,
  type IssueDetailsRow,
} from '../../db/issue-details';
import { createIssueLinkRepository } from '../../db/issue-links';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { createMcpRequestRepository } from '../../db/mcp-requests';
import { createNotificationRepository } from '../../db/notifications';
import { createOutboxRepository } from '../../db/outbox';
import { createRulesRepository } from '../../db/rules';
import { createSearchRepository } from '../../db/search';
import { createStatusRepository } from '../../db/statuses';
import { createStatusHistoryRepository } from '../../db/status-history';
import { createSyncStateRepository } from '../../db/sync-state';
import { createWorklogRepository } from '../../db/worklogs';
import { Outbox } from '../../sync/outbox';
import { createMcpToolset } from '../tools';
import { createErrorQueries } from '../../data/error-queries';
import { createDecisionMutations } from '../../data/decision-mutations';
import { createDecisionQueries } from '../../data/decision-queries';
import { createDecisionRepository } from '../../db/decisions';
import { createSearchPageQueries } from '../../data/search-queries';
import { createReleaseQueries } from '../../data/release-queries';
import { createReleaseNotesRepository } from '../../db/release-notes';
import { createErrorLog } from '../../errors/log';
import type { McpCaller } from '../types';

export const ME = { id: 'me-1', name: 'Ana Pop' };
export const NOW = Date.parse('2026-10-14T10:00:00Z');

const client = (id: string, canWrite: boolean): McpCaller => ({
  client: {
    id,
    kind: 'other',
    label: id,
    account: 'https://northwind.atlassian.net me-1',
    access: canWrite ? 'read-write' : 'read',
    createdAt: 0,
    lastUsedAt: null,
    reportedName: null,
    reportedVersion: null,
  },
  level: canWrite ? 'read-write' : 'read',
});

/** A client that may write, and one that may not. */
export const WRITER = client('writer', true);
export const READER = client('reader', false);

const PRIORITIES = [
  { id: '1', name: 'High' },
  { id: '2', name: 'Low' },
];

interface Options {
  /** "Ask before write tools". */
  askFirst?: boolean;
  /** Signed in to Jira (default) or not. */
  connected?: boolean;
  /** What main-host commands answer, by id: the edge that reaches Jira. */
  commands?: Record<string, unknown>;
  /** The site's rich-text fields. */
  richFields?: { id: string; name: string }[];
  /** What query `workedOn` answers (the Worked on filter). */
  workedOn?: WorkedOn;
  allowJql?: boolean;
  /** The sites AI assistants may act on without asking. */
  browserSites?: string[];
  online?: boolean;
  /** Today's timers (store `timers`). */
  timers?: unknown[];
  /** The plugins, as store `plugins.list` holds them. */
  plugins?: unknown[];
  /** Inbox's items, as main built them. */
  inboxItems?: InboxItem[];
  /** What query `standup` answers, by date. */
  standup?: (date: string) => Standup;
  /** Jira's versions by project: unreleased, and the latest released. */
  versions?: {
    open?: Record<string, { name: string; releaseDate?: string }[]>;
    released?: Record<string, { name: string; releaseDate?: string }[]>;
  };
}

/**
 * The tools over a real schema, real queries and real mutations, offline: only
 * Jira's answers (commands), the clock and sync's announcements are fake.
 */
export function toolHarness(options: Options = {}) {
  const db = testDatabase();
  const issues = createIssueRepository(db);
  const issueDetails = createIssueDetailsRepository(db);
  const issueLinks = createIssueLinkRepository(db);
  const worklogs = createWorklogRepository(db);
  const rules = createRulesRepository(db);
  const statuses = createStatusRepository(db);
  const requests = createMcpRequestRepository(db, { now: () => NOW });
  const files = {
    save: () => undefined,
    hold: () => undefined,
    take: () => undefined,
    release: () => undefined,
  } as never;
  const outbox = new Outbox({
    db,
    outbox: createOutboxRepository(db),
    issueDetails,
    issues,
    worklogs,
    client: () => null,
    online: () => false,
    settled: async () => undefined,
    refresh: async () => undefined,
    changed: () => undefined,
    isOfflineError: () => true,
    me: () => ME.id,
    siteUrl: () => null,
    files,
    now: () => NOW,
  });
  const none = () => null;
  const service = {
    recheckState: () => undefined,
    resort: () => undefined,
    resetBuiltIn: (rule: unknown) => rule,
  } as never;
  const errors = createErrorLog(db, { now: () => NOW });
  const decisions = createDecisionRepository(db);
  const search = createSearchRepository(db, { me: () => ME.id } as never);
  const queries = {
    ...createErrorQueries({ errors: errors.repository }),
    ...createDecisionQueries({ decisions }),
    ...createSearchPageQueries({
      search,
      decisions,
    }),
    ...createQueries({
      issues,
      releaseLaneKeys: () => [],
      search,
      issueDetails,
      outbox,
      issueLinks,
      worklogs,
      statusHistory: createStatusHistoryRepository(db),
      syncState: createSyncStateRepository(db),
      inbox: () =>
        ({
          items: options.inboxItems ?? [],
          snoozed: [],
          clearedToday: [],
          ruleNames: {},
        }) as never,
      inboxEvents: createInboxRepository(db),
      rules,
      rulesService: service,
      statuses,
      notifications: createNotificationRepository(db),
      customFields: () => [],
      sprintField: none,
      person: none,
      people: () => [],
      priorities: () => PRIORITIES,
      linkTypes: () => [],
      pointsField: none,
      storyPointFields: () => [],
      startDateField: none,
      keepFor: () => 30 * 86_400_000,
      me: () => ME.id,
      about: { version: '0', buildDate: '', dbFile: '' },
      attachmentCache: () => ({ bytes: 0, files: 0 }),
      clearSizes: () => ({}) as never,
    }),
    issueRichFields: () => ({ data: [], syncedAt: null }),
    richTextFields: () => ({ data: options.richFields ?? [], syncedAt: null }),
    workedOn: () => ({
      data: options.workedOn ?? NOT_WORKED_ON,
      syncedAt: null,
    }),
    standup: ({ date }: { date: string }) => ({
      data: options.standup?.(date),
      syncedAt: null,
    }),
  } as unknown as Queries;
  // Release readiness over the same lists; Jira's versions as given.
  Object.assign(
    queries,
    createReleaseQueries({
      projectPage: queries.projectPage,
      issueList: queries.issueList,
      notes: createReleaseNotesRepository(db),
      allVersions: () => options.versions?.open ?? {},
      releasedVersions: () => options.versions?.released ?? {},
    }),
  );

  const ran: { id: string; params: unknown }[] = [];
  const commands = {
    run: async (id: string, params: unknown) => {
      ran.push({ id, params });
      return options.commands?.[id];
    },
  } as never;
  const mutations = {
    ...createIssueMutations({
      issues,
      issueLinks,
      outbox,
      me: () => ME as never,
      person: none,
      statusOf: (key, statusId) =>
        issueDetails.transitions(key)?.find((s) => s.id === statusId) ?? null,
      firstStatus: () => ({ id: '1', name: 'To Do', category: 'new' }),
      priorities: () => PRIORITIES,
      linkTypes: () => [],
      pointsField: none,
      sprintField: none,
      sprints: () => [],
      startDateField: none,
      versions: () => [],
      issueDetails,
      files,
      now: () => NOW,
    }),
    ...createWorklogMutations({
      issues,
      worklogs,
      issueDetails,
      outbox,
      me: () => ME as never,
      stepMinutes: () => 1,
    }),
    ...createRuleMutations({ rules, statuses, service }),
    ...createDecisionMutations({
      decisions,
      comment: (key, id) =>
        issueDetails.comments(key).find((one) => one.id === id) ?? null,
      now: () => NOW,
    }),
  } as unknown as Mutations;
  // What each caller made, shared by the tools and approving, as in the app.
  const made = createRunMade();
  Object.assign(
    mutations,
    createMcpMutations({
      mutations: () => mutations,
      commands,
      requests,
      onApproved: (id) => made.approved(id),
      now: () => NOW,
      // As the toolset's: what approving announced lands with the rest.
      changed: (touched) => announced.push(touched),
    }),
  );

  /** What the tools announced changed, call by call. */
  const announced: string[][] = [];
  const preferences = {
    mcpMode: 'read-write',
    askBeforeChanges: options.askFirst ?? false,
    allowJiraSearch: options.allowJql ?? false,
    browserSites: options.browserSites ?? [],
    // Mon–Fri, no days off: release readiness's working days.
    workingDays: [1, 2, 3, 4, 5],
    daysOff: [],
  };
  const connection =
    options.connected === false
      ? { status: 'disconnected' }
      : { status: 'connected', account: ME };
  // What the tools read of the stores; the preferences for any other.
  const stored: Record<string, unknown> = {
    'jira.connection': connection,
    timers: { entries: options.timers ?? [] },
    'plugins.list': options.plugins ?? [],
  };
  const toolset = createMcpToolset({
    made,
    queries,
    mutations,
    commands,
    stores: {
      get: (name: string) => stored[name] ?? preferences,
    } as never,
    sync: {
      read: async () => undefined,
      refresh: async () => undefined,
      refreshAll: async () => [],
      status: () => [],
      changed: (topics: string[]) => announced.push(topics),
    } as never,
    requests,
    online: () => options.online ?? true,
    now: () => NOW,
    newId: () => 'request-1',
    errors,
  });

  /** Stores an issue as sync would, its details fetched. */
  const addIssue = (
    key: string,
    fields: Partial<IssueRow> = {},
    details: Partial<IssueDetailsRow> = {},
  ) => {
    const row = MockIssueRow({ key, ...fields });
    issues.upsertRows([row]);
    issueDetails.replace(
      { key, description_md: '', comments: [], attachments: [], ...details },
      NOW,
    );
    issueDetails.replaceExtras(
      key,
      {
        transitions: {
          from: row.status_id,
          moves: [
            {
              transitionId: 't1',
              to: {
                id: 'review',
                name: 'In Review',
                category: 'indeterminate',
              },
            },
          ],
        },
      },
      NOW,
    );
  };

  return {
    tools: toolset.tools(),
    db,
    queries,
    call: (
      name: string,
      args: Record<string, unknown> = {},
      caller: McpCaller = WRITER,
    ) => {
      const found = toolset.tools().find((tool) => tool.name === name);
      if (!found) throw new Error(`No tool ${name}.`);
      return found.run(args, caller);
    },
    addIssue,
    issueDetails,
    issues,
    requests,
    announced,
    mutations,
    rules,
    ran,
    errors,
    decisions,
    /** Full-text search's index, caught up (main's indexing job does it). */
    catchUpSearch: () => search.catchUp(),
  };
}

/** A tool's answer when it worked; fails the test when it didn't. */
export function data(result: { ok: boolean; data?: unknown; error?: string }) {
  if (!result.ok) throw new Error(`The tool failed: ${result.error}`);
  return result.data as Record<string, never>;
}
