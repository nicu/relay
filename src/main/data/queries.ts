// Query implementations, by registry name. Shared by ipc/data (renderers) and,
// later, mcp/ (LLM apps): neither writes SQL or calls Jira itself.

import { statSync } from 'node:fs';
import { isNoiseChange } from '../../shared/inbox-text';
import type { Snapshot } from '../../shared/data/models';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { InboxRepository } from '../db/inbox';
import { EVENT_WINDOW } from './inbox';
import type { IssueDetailsRepository } from '../db/issue-details';
import type { IssueRepository } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RulesService } from '../rules/service';
import type { SyncStateRepository } from '../db/sync-state';
import type { SearchRepository } from '../db/search';
import type { WorklogRepository } from '../db/worklogs';
import { topics } from '../../shared/data/topics';
import type { ClearDataTarget } from '../../shared/settings';
import type { SiteField } from '../jira';
import type { BuiltInbox } from './inbox';

export type Queries = {
  [Q in QueryName]: (params: QueryParams<Q>) => Snapshot<QueryResult<Q>>;
};

export function createQueries(deps: {
  issues: IssueRepository;
  search: SearchRepository;
  issueDetails: IssueDetailsRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  inbox: () => BuiltInbox;
  inboxEvents: InboxRepository;
  rules: RulesRepository;
  rulesService: RulesService;
  statuses: StatusRepository;
  notifications: NotificationRepository;
  /** The site's custom fields, once looked up. */
  customFields: () => SiteField[];
  /** The site's sprint custom field, once looked up. */
  sprintField: () => string | null;
  /** The signed-in user's account id. */
  me: () => string | null;
  about: { version: string; buildDate: string; dbFile: string };
  /** What the attachment cache holds on disk. */
  attachmentCache: () => { bytes: number; files: number };
  /** What each Clear data choice would free, in bytes. */
  clearSizes: () => Record<ClearDataTarget, number>;
}): Queries {
  const { issues, worklogs, syncState } = deps;
  const synced = (topic: Parameters<typeof syncState.get>[0]) =>
    syncState.get(topic).lastSyncedAt;
  // Stored events on one issue in the last EVENT_WINDOW, with their levels.
  // Older ones kept for open Needs me items stay out, as before.
  const activityOf = (key: string) => {
    const levels = deps.rules.levels();
    const since = Date.now() - EVENT_WINDOW;
    return deps.inboxEvents
      .events()
      .filter(
        (event) =>
          event.issueKey === key && event.at >= since && !isNoiseChange(event),
      )
      .map((event) => ({
        ...event,
        level: levels.get(event.id)?.level ?? 'hidden',
        ruleIds: levels.get(event.id)?.ruleIds ?? [],
      }));
  };
  const fileSize = (file: string) => {
    try {
      return statSync(file).size;
    } catch {
      return 0;
    }
  };
  return {
    issueList: (params) => ({
      data: issues.list(params.view),
      syncedAt: syncState.get(QUERY_TOPICS.issueList(params)).lastSyncedAt,
    }),
    inbox: (params) => {
      const { ruleNames, items, snoozed, clearedToday } = deps.inbox();
      return {
        data: { ruleNames, items, snoozed, clearedToday },
        syncedAt: syncState.get(QUERY_TOPICS.inbox(params)).lastSyncedAt,
      };
    },
    searchIssues: ({ text, limit }) => ({
      data: deps.search.search(text, Math.min(limit ?? 8, 50)),
      syncedAt: syncState.get(QUERY_TOPICS.issueList({ view: 'assigned' }))
        .lastSyncedAt,
    }),
    worklogs: (params) => ({
      data: worklogs.week(params.week),
      syncedAt: syncState.get(QUERY_TOPICS.worklogs(params)).lastSyncedAt,
    }),
    rules: (params) => {
      return {
        data: {
          rules: deps.rules.list().map((rule) => ({ rule })),
          runs: deps.rules.runs(20),
        },
        syncedAt: synced(QUERY_TOPICS.rules(params)),
      };
    },
    projectStatuses: (params) => ({
      data: deps.statuses.all(),
      syncedAt: synced(QUERY_TOPICS.projectStatuses(params)),
    }),
    notifications: (params) => ({
      data: deps.notifications.list(Math.min(params.limit ?? 200, 1000)),
      syncedAt: synced(QUERY_TOPICS.notifications(params)),
    }),
    issueActivity: (params) => ({
      data: activityOf(params.key),
      syncedAt: synced(QUERY_TOPICS.issueActivity(params)),
    }),
    issueDetails: (params) => {
      const found = issues.withRaw(params.key);
      const details = deps.issueDetails.details(params.key);
      const fields = rawFields(found?.raw);
      return {
        data: found
          ? {
              issue: found.issue,
              description: details?.description ?? null,
              comments: deps.issueDetails.comments(params.key),
              attachments: deps.issueDetails.attachments(params.key),
              activity: activityOf(params.key),
              detailsSyncedAt: details?.syncedAt ?? null,
              assignee: assigneeOf(fields.assignee, deps.me()),
              priority: nameOf(fields.priority),
              sprint: sprintOf(fields, deps.sprintField()),
              seenAt: found.seenAt,
            }
          : null,
        syncedAt: synced(QUERY_TOPICS.issueDetails(params)),
      };
    },
    settingsInfo: (params) => {
      const { about } = deps;
      const keys = new Map(
        [...issues.list('involved'), ...issues.list('assigned')].map(
          (issue) => [issue.key, issue.projectKey],
        ),
      );
      const rules = deps.rules.list();
      const test = deps.rulesService.testInUse();
      return {
        data: {
          version: about.version,
          buildDate: about.buildDate,
          dbSize: fileSize(about.dbFile) + fileSize(`${about.dbFile}-wal`),
          attachmentCache: deps.attachmentCache(),
          clearSizes: deps.clearSizes(),
          lastSync: synced(topics.inbox()),
          issueCount: keys.size,
          projects: [...new Set(keys.values())].sort(),
          ruleCount: rules.length,
          rulesOn: rules.filter((rule) => rule.enabled).length,
          fields: deps.customFields(),
          testField: test.field,
          testTemplate: test.template,
        },
        syncedAt: synced(QUERY_TOPICS.settingsInfo(params)),
      };
    },
  };
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The `fields` object of a raw Jira issue payload. */
function rawFields(raw: unknown): Fields {
  return isObject(raw) && isObject(raw.fields) ? raw.fields : {};
}

const nameOf = (value: unknown): string | undefined =>
  isObject(value) && typeof value.name === 'string' && value.name
    ? value.name
    : undefined;

function assigneeOf(value: unknown, me: string | null) {
  if (!isObject(value) || typeof value.accountId !== 'string') return undefined;
  const avatars = isObject(value.avatarUrls) ? value.avatarUrls : {};
  const avatar = avatars['48x48'];
  return {
    id: value.accountId,
    name: typeof value.displayName === 'string' ? value.displayName : 'Unknown',
    avatarUrl: typeof avatar === 'string' ? avatar : undefined,
    isMe: me !== null && value.accountId === me,
  };
}

/** The active sprint's name, else the latest one's. */
function sprintOf(fields: Fields, field: string | null): string | undefined {
  const value = field ? fields[field] : undefined;
  const sprints = (Array.isArray(value) ? value : []).filter(
    (sprint): sprint is Fields =>
      isObject(sprint) && typeof sprint.name === 'string',
  );
  const active = sprints.find(
    (sprint) => String(sprint.state).toLowerCase() === 'active',
  );
  if (active) return active.name as string;
  const time = (sprint: Fields) => {
    const at = Date.parse(String(sprint.startDate ?? ''));
    return Number.isNaN(at) ? -Infinity : at;
  };
  const latest = sprints.reduce<Fields | undefined>(
    (best, sprint) =>
      !best ||
      time(sprint) > time(best) ||
      (time(sprint) === time(best) &&
        Number(sprint.id ?? 0) > Number(best.id ?? 0))
        ? sprint
        : best,
    undefined,
  );
  return latest?.name as string | undefined;
}

/** Runs a query by name with its params. */
export function runQuery<Q extends QueryName>(
  queries: Queries,
  query: Q,
  params: QueryParams<Q>,
): Snapshot<QueryResult<Q>> {
  return (queries[query] as (p: QueryParams<Q>) => Snapshot<QueryResult<Q>>)(
    params,
  );
}
