import { AsyncLocalStorage } from 'node:async_hooks';

/** The sync topic (or command) whose Jira requests are being counted. */
const scope = new AsyncLocalStorage<{ topic: string; count: number }>();

/** A download whose body skips jira.js (takeBody). */
const takers = new AsyncLocalStorage<{
  path: string;
  take: (response: Response & { body: ReadableStream<Uint8Array> }) => void;
}>();

/**
 * `fetch` for the Jira clients: counts each request against the topic whose
 * work is running (async context), then sends it unchanged. Inside
 * `takeBody`, the asked-for file's response goes to its taker instead.
 */
export const countingFetch = async (url: string, init: RequestInit) => {
  const current = scope.getStore();
  if (current) current.count++;
  const response = await fetch(url, init);
  const taker = takers.getStore();
  // Only the file's own URL: the same client also refreshes its token.
  if (
    !taker ||
    !response.ok ||
    !response.body ||
    !new URL(url).pathname.endsWith(taker.path)
  ) {
    return response;
  }
  taker.take(response as Response & { body: ReadableStream<Uint8Array> });
  return new Response(null, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};

/**
 * Runs `work`, a jira.js call that downloads a file, and hands the
 * successful (2xx) response whose path ends in `path` to `take`, its body
 * unread, with its status and headers (a ranged download's 206 and
 * Content-Range): jira.js gets an empty body instead of reading a large file
 * (a video) into memory. jira.js still sends the request, so auth, token
 * refresh and retries are its own.
 */
export function takeBody<T>(
  path: string,
  take: (response: Response & { body: ReadableStream<Uint8Array> }) => void,
  work: () => Promise<T>,
): Promise<T> {
  return takers.run({ path, take }, work);
}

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
