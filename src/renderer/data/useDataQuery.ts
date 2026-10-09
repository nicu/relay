import { useQuery } from '@tanstack/react-query';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import { useSyncStatus } from './useSyncStatus';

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
