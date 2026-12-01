import { useRef } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import {
  QUERY_READS,
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { Snapshot } from '../../shared/data/models';
import { useSyncStatus, useSyncStatuses } from './useSyncStatus';
import { readsMeta } from './readsMeta';

export interface ReadResult<T> {
  data: T | undefined;
  /** `loading` only while there is no local data at all. */
  status: 'loading' | 'ready' | 'error';
  /** Main is syncing this topic with Jira; show quietly, never block. */
  refreshing: boolean;
  syncedAt: number | null;
  error: string | undefined;
}

/**
 * Reads a registry query through the bridge; the base of every read hook.
 * `select` picks what the caller needs from the result: the same read and
 * cache, and the caller renders again only when what it picked changes.
 * `enabled: false` reads nothing (so main syncs nothing for it) until it's
 * turned on. `sync: false` reads only what's stored, never asking main to
 * refresh its topic from Jira (the sidebar's counts: always shown, so they
 * mustn't add requests); it still follows every change to its tables.
 */
export function useDataQuery<Q extends QueryName, S = QueryResult<Q>>(
  query: Q,
  params: QueryParams<Q>,
  select?: (data: QueryResult<Q>) => S,
  {
    enabled = true,
    sync: refresh = true,
  }: { enabled?: boolean; sync?: boolean } = {},
): ReadResult<S> {
  const topic = QUERY_TOPICS[query](params);
  const sync = useSyncStatus(topic);
  const result = useQuery({
    // Its own key when quiet, as `readOnce`'s: a view mounting later still
    // reads and refreshes for itself.
    queryKey: refresh
      ? [topic, query, params]
      : [topic, 'quiet', query, params],
    queryFn: () =>
      refresh
        ? window.relay.data.read(query, params)
        : window.relay.data.read(query, params, { sync: false }),
    meta: readsMeta(QUERY_READS[query]),
    enabled,
    // Only when asked: without one, a read keeps react-query's memo.
    select: (select
      ? (snapshot) => ({ ...snapshot, data: select(snapshot.data) })
      : undefined) as
      | ((snapshot: Snapshot<QueryResult<Q>>) => Snapshot<S>)
      | undefined,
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
 * cache with single reads. Ready once every part has local data; `parts`
 * holds each one as it arrives (undefined until then), for callers that
 * show what's there without waiting for the rest.
 */
export function useDataQueries<Q extends QueryName>(
  query: Q,
  paramsList: QueryParams<Q>[],
): ReadResult<QueryResult<Q>[]> & { parts: (QueryResult<Q> | undefined)[] } {
  const topics = paramsList.map((params) => QUERY_TOPICS[query](params));
  const syncs = useSyncStatuses(topics);
  const results = useQueries({
    queries: paramsList.map((params, index) => ({
      queryKey: [topics[index], query, params],
      queryFn: () => window.relay.data.read(query, params),
      meta: readsMeta(QUERY_READS[query]),
    })),
  });

  // The same array while every part is the same, so memos on it hold.
  const lastParts = useRef<unknown[]>([]);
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
    parts: sameParts(
      lastParts,
      results.map((result) => result.data?.data),
    ),
    status: failed ? 'error' : loading ? 'loading' : 'ready',
    refreshing: syncs.some((sync) => sync.state === 'syncing'),
    syncedAt: synced.includes(null) ? null : Math.min(...(synced as number[])),
    error:
      failed?.error instanceof Error
        ? failed.error.message
        : syncs.find((sync) => sync.state === 'error')?.error,
  };
}

/** The kept array when `next` holds the same parts, else `next` (kept). */
function sameParts<T>(kept: { current: unknown[] }, next: T[]): T[] {
  const same =
    kept.current.length === next.length &&
    next.every((part, index) => part === kept.current[index]);
  if (!same) kept.current = next;
  return kept.current as T[];
}
