import { QueryClient } from '@tanstack/react-query';
import type { Page } from '../../shared/data/params';
import type { Source } from '../../shared/data/tables';
import { readsMeta } from './readsMeta';
import {
  QUERY_READS,
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';

/**
 * This window's cache over main's SQLite. Freshness belongs to main, so
 * entries never go stale on their own: `data:changed` names the tables
 * written, and every read that reads one (its `meta.reads`, the query's
 * `reads`) is read again. Query keys start with the topic, what ⌘R syncs.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      retry: false,
      refetchOnWindowFocus: false,
      // Reads go to main's SQLite, never the network: offline they still run
      // (the default pauses them while Chromium reports no connection).
      networkMode: 'always',
    },
  },
});

window.relay.data.onChanged((written) => {
  const changed = new Set<string>(written);
  void queryClient.invalidateQueries({
    predicate: ({ meta }) =>
      !!(meta?.reads as readonly Source[] | undefined)?.some((source) =>
        changed.has(source),
      ),
  });
});

/** A paged read's items alone (`select` for a view that shows one page). */
export const itemsOf = <T>(page: Page<T>): T[] => page.items;

/**
 * A read outside a component (a menu, a command): what's stored, with no
 * sync, shared while it holds, so opening a menu never reaches Jira and ten
 * rows' menus read once. Its own key: a view that mounts later still reads
 * and refreshes for itself.
 */
export async function readOnce<Q extends QueryName>(
  query: Q,
  params: QueryParams<Q>,
): Promise<QueryResult<Q>> {
  const snapshot = await queryClient.fetchQuery({
    queryKey: [QUERY_TOPICS[query](params), 'once', query, params],
    meta: readsMeta(QUERY_READS[query]),
    queryFn: () => window.relay.data.read(query, params, { sync: false }),
  });
  return snapshot.data;
}

/**
 * Called after any stored data changed, once this window's cache knows
 * (an open checklist menu reads its rows again).
 */
export function onDataChange(listener: () => void): () => void {
  return window.relay.data.onChanged(() => listener());
}
