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

/** The cloud surface and the raw sender over one client (one set of credentials). */
export function createSurfaceClient(config: ClientConfig): JiraClient {
  const pause = createRequestPause();
  const send = config.fetch ?? fetch;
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
