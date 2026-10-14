import { createCloudClient, type CloudClient } from 'jira.js';
import { createClient, type ClientConfig } from 'jira.js/core';
import { countingFetch } from './requests';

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

export interface JiraCredentials {
  clientId: string;
  clientSecret: string;
  cloudId: string;
  refreshToken: string;
  /** Optional: a fresh access token avoids an immediate refresh. */
  accessToken?: string;
  /** Epoch milliseconds when `accessToken` expires. */
  expiresAt?: number;
}

/**
 * A Jira Cloud REST v3 client that refreshes its own access token.
 * Atlassian rotates the refresh token on every refresh; `onRefreshToken`
 * receives each new one and must persist it.
 */
export function createJiraClient(
  credentials: JiraCredentials,
  onRefreshToken: (refreshToken: string) => void,
): JiraClient {
  return createSurfaceClient({
    fetch: countingFetch,
    auth: {
      type: 'oauth2',
      ...credentials,
      onTokenRefresh: (event) => {
        if (event.refreshToken) onRefreshToken(event.refreshToken);
      },
    },
  });
}
