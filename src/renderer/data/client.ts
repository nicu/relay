import { QueryClient } from '@tanstack/react-query';

/**
 * This window's cache over main's SQLite. Freshness belongs to main, so
 * entries never go stale on their own: `data:changed` invalidates them.
 * Query keys start with the topic, so invalidating `[topic]` matches them.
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

window.jiraAssistant.data.onChanged((topics) => {
  for (const topic of topics) {
    void queryClient.invalidateQueries({ queryKey: [topic] });
  }
});
