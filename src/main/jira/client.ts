import { createCloudClient, type CloudClient } from 'jira.js';
import { createClient, type ClientConfig } from 'jira.js/core';

/**
 * Jira Cloud REST v3, plus `sendRequest` for what jira.js doesn't wrap: the
 * undocumented dev-status API (jira/development.ts), and attachment content
 * with a `Range` header (features/attachments.ts). Auth, token refresh and
 * retries stay jira.js's either way.
 */
export type JiraClient = CloudClient & {
  sendRequest: <T>(options: {
    url: string;
    searchParams?: Record<string, unknown>;
    headers?: Record<string, string>;
    signal?: AbortSignal;
  }) => Promise<T>;
};

/** The cloud surface and the raw sender over one client (one set of credentials). */
export function createSurfaceClient(config: ClientConfig): JiraClient {
  const core = createClient(config);
  return {
    ...createCloudClient(core),
    sendRequest: (options) => core.sendRequest(options),
  };
}
