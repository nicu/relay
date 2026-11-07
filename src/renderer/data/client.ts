import { QueryClient } from '@tanstack/react-query';
import type { Snapshot } from '../../shared/data/models';
import {
  QUERY_TOPICS,
  type QueryName,
  type QueryParams,
  type QueryResult,
} from '../../shared/data/queries';
import type { Topic } from '../../shared/data/topics';

/**
 * This window's cache over main's SQLite. Freshness belongs to main, so
 * entries never go stale on their own: `data:changed` invalidates them.
 * Query keys start with the topic; a read also holds the topics it says its
 * data came from (`Snapshot.dependsOn`), so a change to either refreshes it.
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

window.relay.data.onChanged((topics) => {
  const changed = new Set<unknown>(topics);
  void queryClient.invalidateQueries({
    predicate: ({ queryKey, state }) => {
      const snapshot = state.data as Snapshot<unknown> | undefined;
      return (
        changed.has(queryKey[0]) ||
        !!snapshot?.dependsOn?.some((topic) => changed.has(topic))
      );
    },
  });
});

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
    queryFn: () => window.relay.data.read(query, params, { sync: false }),
  });
  return snapshot.data;
}

/** Reads a topic from Jira now, however fresh; failures show in its status. */
export function refreshTopic(topic: Topic) {
  void window.relay.data.refresh(topic).catch(() => undefined);
}

/**
 * Called after any stored data changed, once this window's cache knows
 * (an open checklist menu reads its rows again).
 */
export function onDataChange(listener: () => void): () => void {
  return window.relay.data.onChanged(() => listener());
}
