import { isAuthError, isNetworkError, isNotFoundError } from 'jira.js';
import type { JiraAccount, JiraSite } from '../../shared/jira-connection';
import { createSurfaceClient, type JiraClient } from './client';
import { JiraAuthError } from './errors';
import { countingFetch } from './requests';

export interface ApiTokenCredentials {
  /** Normalised site URL, `https://your-team.atlassian.net`. */
  siteUrl: string;
  email: string;
  apiToken: string;
}

/** A Jira Cloud site's host: `your-team.atlassian.net` or `your-team.jira.com`. */
const JIRA_CLOUD_HOST =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:atlassian\.net|jira\.com)$/;

/**
 * Accepts what people type for their site (`your-team`, `your-team.atlassian.net`,
 * a pasted issue URL) and returns its origin, or null if it isn't a Jira
 * Cloud site. The API token goes to this host, so only Atlassian's own
 * domains are accepted.
 */
export function normalizeSiteUrl(input: string): string | null {
  let value = input.trim();
  if (!value) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    let host = new URL(value).hostname.toLowerCase();
    if (!host.includes('.')) host = `${host}.atlassian.net`;
    if (!JIRA_CLOUD_HOST.test(host)) return null;
    return `https://${host}`;
  } catch {
    return null;
  }
}

/** A Jira Cloud REST v3 client authenticated with email + API token. */
export function createTokenClient(
  credentials: ApiTokenCredentials,
): JiraClient {
  return createSurfaceClient({
    host: credentials.siteUrl,
    fetch: countingFetch,
    auth: {
      type: 'basic',
      email: credentials.email,
      apiToken: credentials.apiToken,
    },
  });
}

/** The site's cloud id from its public tenant info, kept for a later OAuth switch. */
async function fetchCloudId(siteUrl: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${siteUrl}/_edge/tenant_info`);
    if (!response.ok) return undefined;
    return ((await response.json()) as { cloudId?: string }).cloudId;
  } catch {
    return undefined;
  }
}

/**
 * Checks an email + API token against a site and reads the account.
 * Rejects with `JiraAuthError` (`invalid-credentials`, `invalid-site`, `network`).
 */
export async function verifyApiToken(
  credentials: ApiTokenCredentials,
): Promise<{
  site: JiraSite;
  account: JiraAccount;
  client: JiraClient;
}> {
  const client = createTokenClient(credentials);
  const host = new URL(credentials.siteUrl).hostname;
  let account: JiraAccount;
  try {
    const user = await client.myself.getCurrentUser();
    account = {
      id: user.accountId ?? '',
      name: user.displayName ?? credentials.email,
      avatarUrl: user.avatarUrls?.['48x48'],
      email: user.emailAddress || credentials.email,
    };
  } catch (error) {
    if (isAuthError(error)) {
      throw new JiraAuthError(
        'invalid-credentials',
        "Atlassian didn't accept that email and token.",
        {
          cause: error,
        },
      );
    }
    if (isNotFoundError(error)) {
      throw new JiraAuthError(
        'invalid-site',
        `No Jira site answers at ${host}.`,
        { cause: error },
      );
    }
    if (isNetworkError(error)) {
      throw new JiraAuthError(
        'network',
        `Couldn't reach ${host}. Check the address and your connection.`,
        {
          cause: error,
        },
      );
    }
    throw new JiraAuthError(
      'unknown',
      error instanceof Error ? error.message : String(error),
      {
        cause: error,
      },
    );
  }

  const site: JiraSite = {
    cloudId: await fetchCloudId(credentials.siteUrl),
    name: host.split('.')[0],
    url: credentials.siteUrl,
  };
  return { site, account, client };
}
