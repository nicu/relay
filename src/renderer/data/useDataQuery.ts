import { useQueries, useQuery } from '@tanstack/react-query';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import { useSyncStatus, useSyncStatuses } from './useSyncStatus';

export interface ReadResult<T> {
  data: T | undefined;
  /** `loading` only while there is no local data at all. */
  status: 'loading' | 'ready' | 'error';
  /** Main is syncing this topic with Jira; show quietly, never block. */
  refreshing: boolean;
  syncedAt: number | null;
  error: string | undefined;
}

/** Reads a registry query through the bridge; the base of every read hook. */
export function useDataQuery<Q extends QueryName>(
  query: Q,
  params: QueryParams<Q>,
): ReadResult<QueryResult<Q>> {
  const topic = QUERY_TOPICS[query](params);
  const sync = useSyncStatus(topic);
  const result = useQuery({
    queryKey: [topic, query, params],
    queryFn: () => window.jiraAssistant.data.read(query, params),
  });

  const snapshot = result.data;
  // A first sync that has not landed yet still counts as loading.
  const waitingForFirstSync =
    snapshot?.syncedAt === null && sync.state === 'syncing';
  return {
    data: snapshot?.data,
    status: result.isError
      ? 'error'
      : !snapshot || waitingForFirstSync
        ? 'loading'
        : 'ready',
    refreshing: sync.state === 'syncing',
    syncedAt: snapshot?.syncedAt ?? sync.lastSyncedAt,
    error:
      result.error instanceof Error
        ? result.error.message
        : sync.state === 'error'
          ? sync.error
          : undefined,
  };
}

/**
 * Reads one query for several params at once (a month's weeks), sharing the
 * cache with single reads. Ready once every part has local data.
 */
export function useDataQueries<Q extends QueryName>(
  query: Q,
  paramsList: QueryParams<Q>[],
): ReadResult<QueryResult<Q>[]> {
  const topics = paramsList.map((params) => QUERY_TOPICS[query](params));
  const syncs = useSyncStatuses(topics);
  const results = useQueries({
    queries: paramsList.map((params, index) => ({
      queryKey: [topics[index], query, params],
      queryFn: () => window.jiraAssistant.data.read(query, params),
    })),
  });

  const failed = results.find((result) => result.isError);
  const loading = results.some(
    (result, index) =>
      !result.data ||
      (result.data.syncedAt === null && syncs[index].state === 'syncing'),
  );
  const synced = results.map((result) => result.data?.syncedAt ?? null);
  return {
    data: results.every((result) => result.data)
      ? results.map((result) => result.data!.data)
      : undefined,
    status: failed ? 'error' : loading ? 'loading' : 'ready',
    refreshing: syncs.some((sync) => sync.state === 'syncing'),
    syncedAt: synced.includes(null) ? null : Math.min(...(synced as number[])),
    error:
      failed?.error instanceof Error
        ? failed.error.message
        : syncs.find((sync) => sync.state === 'error')?.error,
  };
}
