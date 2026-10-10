// Query implementations, by registry name. Shared by ipc/data (renderers) and,
// later, mcp/ (LLM apps): neither writes SQL or calls Jira itself.

import type { Snapshot } from '../../shared/data/models';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { IssueRepository } from '../db/issues';
import type { SyncStateRepository } from '../db/sync-state';
import type { WorklogRepository } from '../db/worklogs';
import type { BuiltInbox } from './inbox';

export type Queries = {
  [Q in QueryName]: (params: QueryParams<Q>) => Snapshot<QueryResult<Q>>;
};

export function createQueries(deps: {
  issues: IssueRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  inbox: () => BuiltInbox;
}): Queries {
  const { issues, worklogs, syncState } = deps;
  return {
    issueList: (params) => ({
      data: issues.list(params.view),
      syncedAt: syncState.get(QUERY_TOPICS.issueList(params)).lastSyncedAt,
    }),
    inbox: (params) => {
      const { items, snoozed, clearedToday } = deps.inbox();
      return {
        data: { items, snoozed, clearedToday },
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
