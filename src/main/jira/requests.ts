import { AsyncLocalStorage } from 'node:async_hooks';

/** The sync topic (or command) whose Jira requests are being counted. */
const scope = new AsyncLocalStorage<{ topic: string; count: number }>();

/**
 * `fetch` for the Jira clients: counts each request against the topic whose
 * work is running (async context), then sends it unchanged.
 */
export const countingFetch = (url: string, init: RequestInit) => {
  const current = scope.getStore();
  if (current) current.count++;
  return fetch(url, init);
};

/**
 * Runs `work` and logs, at debug level, how many Jira requests it made, so a
 * sync's cost can be checked in the dev console. Nested runs count apart.
 */
export async function countRequests<T>(
  topic: string,
  work: () => Promise<T>,
): Promise<T> {
  const current = { topic, count: 0 };
  try {
    return await scope.run(current, work);
  } finally {
    if (current.count > 0) {
      console.debug(`[jira] ${topic}: ${current.count} request(s)`);
    }
  }
}
