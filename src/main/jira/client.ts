import { createCloudClient, type CloudClient } from 'jira.js';
import { countingFetch } from './requests';

export type { CloudClient as JiraClient };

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
): CloudClient {
  return createCloudClient({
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
