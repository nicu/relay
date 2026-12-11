import { createCloudClient, type CloudClient } from 'jira.js';
import { createClient, type Client, type ClientConfig } from 'jira.js/core';
import { createRequestPause, type RequestPause } from './rate-limit';

/**
 * Jira Cloud REST v3, plus `sendRequest` for what jira.js doesn't wrap: the
 * undocumented dev-status API (jira/development.ts), and attachment content
 * with a `Range` header (attachments/videos.ts). Auth, token refresh and
 * retries stay jira.js's either way.
 */
export type JiraClient = CloudClient & {
  sendRequest: <T>(options: {
    url: string;
    searchParams?: Record<string, unknown>;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  }) => Promise<T>;
  /** Jira's rate limit on this client; none on a stand-in (the demo's, a test's). */
  pause?: RequestPause;
};

/**
 * Responses read without jira.js's schema check: the issue-shaped ones a
 * sync reads in bulk (search pages, bulkfetch, changelogs, an issue's comments). The
 * check rebuilds the whole response on main (a 100-issue bulkfetch: about
 * 26 ms of 51), and their mappers read the DTOs defensively anyway (issues.ts, issue-details.ts, inbox.ts). Every other
 * endpoint keeps it.
 */
const UNCHECKED = [
  /^\/rest\/api\/3\/search\/jql$/,
  /^\/rest\/api\/3\/issue\/bulkfetch$/,
  /^\/rest\/api\/3\/changelog\/bulkfetch$/,
  /^\/rest\/api\/3\/issue\/[^/]+\/comment$/,
];

/** `core` with the schema left off the responses `UNCHECKED` names. */
export function withoutBulkChecks(core: Client): Client {
  return {
    ...core,
    sendRequest: (request) =>
      core.sendRequest(
        UNCHECKED.some((path) => path.test(request.url))
          ? { ...request, schema: undefined }
          : request,
      ),
  } as Client;
}

/** How long a request waits for Jira's answer to begin before it gives up. */
export const ANSWER_TIMEOUT = 30_000;
/** An upload's (a file's body goes first): longer, but not forever. */
export const UPLOAD_TIMEOUT = 10 * 60_000;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * `send` that gives up when Jira's answer hasn't begun in time, so one
 * stalled request can't hold the outbox's drain or a sync forever. jira.js
 * sees a network error: it retries, then the caller backs off as offline.
 * Only until the headers: a download's body (a video) may take longer.
 */
export function withAnswerTimeout(
  send: Fetch,
  timeouts = { answer: ANSWER_TIMEOUT, upload: UPLOAD_TIMEOUT },
): Fetch {
  return async (url, init) => {
    const upload = init.body != null && typeof init.body !== 'string';
    const limit = new AbortController();
    const timer = setTimeout(
      () =>
        limit.abort(
          new DOMException('Jira didn’t answer in time.', 'TimeoutError'),
        ),
      upload ? timeouts.upload : timeouts.answer,
    );
    const signal = init.signal
      ? AbortSignal.any([init.signal, limit.signal])
      : limit.signal;
    try {
      return await send(url, { ...init, signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

/** The cloud surface and the raw sender over one client (one set of credentials). */
export function createSurfaceClient(config: ClientConfig): JiraClient {
  const pause = createRequestPause();
  const send = withAnswerTimeout(config.fetch ?? fetch);
  const core = createClient({
    ...config,
    fetch: pause.guard((url, init) => send(url, init)),
  });
  return {
    ...createCloudClient(withoutBulkChecks(core)),
    pause,
    sendRequest: (options) => core.sendRequest(options),
  };
}
