// Query implementations, by registry name. Shared by ipc/data (renderers) and,
// later, mcp/ (LLM apps): neither writes SQL or calls Jira itself.

import { statSync } from 'node:fs';
import type { Snapshot } from '../../shared/data/models';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { InboxRepository } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { NotificationRepository } from '../db/notifications';
import type { RulesRepository } from '../db/rules';
import type { StatusRepository } from '../db/statuses';
import type { RulesService } from '../rules/service';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import { topics } from '../../shared/data/topics';
import type { SiteField } from '../jira';
import type { BuiltInbox } from './inbox';

export type Queries = {
  [Q in QueryName]: (params: QueryParams<Q>) => Snapshot<QueryResult<Q>>;
};

export function createQueries(deps: {
  issues: IssueRepository;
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
  about: { version: string; buildDate: string; dbFile: string };
}): Queries {
  const { issues, worklogs, syncState } = deps;
  const synced = (topic: Parameters<typeof syncState.get>[0]) =>
    syncState.get(topic).lastSyncedAt;
  const MONTH = 30 * 24 * 60 * 60 * 1000;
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
      data: issues.search(text, Math.min(limit ?? 8, 50)),
      syncedAt: syncState.get(QUERY_TOPICS.issueList({ view: 'assigned' }))
        .lastSyncedAt,
    }),
    worklogs: (params) => ({
      data: worklogs.week(params.week),
      syncedAt: syncState.get(QUERY_TOPICS.worklogs(params)).lastSyncedAt,
    }),
    rules: (params) => {
      const counts = deps.rules.hitCounts(Date.now() - MONTH);
      return {
        data: {
          rules: deps.rules
            .list()
            .map((rule) => ({ rule, hits: counts.get(rule.id) ?? 0 })),
          runs: deps.rules.runs(20),
        },
        syncedAt: synced(QUERY_TOPICS.rules(params)),
      };
    },
    ruleHits: (params) => ({
      data: deps.rulesService.hits(params.ruleId),
      syncedAt: synced(QUERY_TOPICS.ruleHits(params)),
    }),
    resortPreview: (params) => ({
      data: deps.rulesService.resortPreview(),
      syncedAt: synced(QUERY_TOPICS.resortPreview(params)),
    }),
    projectStatuses: (params) => ({
      data: deps.statuses.all(),
      syncedAt: synced(QUERY_TOPICS.projectStatuses(params)),
    }),
    notifications: (params) => ({
      data: deps.notifications.list(Math.min(params.limit ?? 200, 1000)),
      syncedAt: synced(QUERY_TOPICS.notifications(params)),
    }),
    issueActivity: (params) => {
      const levels = deps.rules.levels();
      return {
        data: deps.inboxEvents
          .events()
          .filter((event) => event.issueKey === params.key)
          .map((event) => ({
            ...event,
            level: levels.get(event.id)?.level ?? 'hidden',
            ruleIds: levels.get(event.id)?.ruleIds ?? [],
          })),
        syncedAt: synced(QUERY_TOPICS.issueActivity(params)),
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
