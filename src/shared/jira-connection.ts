// State of the app's connection to Jira, as every window sees it.
// Held in main (store `jira.connection`), changed only by `jira.*` commands.

export interface JiraAccount {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface JiraSite {
  /** From the site's public tenant info; absent if it couldn't be read. */
  cloudId?: string;
  name: string;
  /** `https://your-team.atlassian.net` */
  url: string;
}

export interface JiraConnectionSummary {
  /** Keys of projects with open issues assigned to the user. */
  projects: string[];
  openAssigned: number;
}

/** What the token form was last filled with; the token itself never leaves main. */
export interface JiraTokenDraft {
  site: string;
  email: string;
}

export type JiraConnection =
  /**
   * Not connected: sign in through the browser (`browser`: this build can),
   * or with an API token. `error`: why the last sign-in didn't work.
   */
  | { status: 'start'; browser: boolean; error?: string }
  /** Waiting for the user to approve the app in the browser. */
  | { status: 'browser' }
  /** Entering site, email and API token. */
  | { status: 'token-entry'; draft?: JiraTokenDraft; error?: string }
  /** Checking the token, or finishing the browser sign-in, with Atlassian. */
  | { status: 'verifying' }
  | {
      status: 'connected';
      account: JiraAccount;
      site: JiraSite;
      /** How it signed in: the browser (OAuth) or an API token. */
      via: 'oauth' | 'token';
      /** Filled right after connecting; absent on later launches until loaded. */
      summary?: JiraConnectionSummary;
    };

export type JiraConnectionStatus = JiraConnection['status'];

/** Where users create a personal Atlassian API token. */
export const ATLASSIAN_API_TOKEN_URL =
  'https://id.atlassian.com/manage-profile/security/api-tokens';

/** A site URL's host (`team.atlassian.net`), or `fallback` if it won't parse. */
export function siteHost(url: string, fallback: string) {
  try {
    return new URL(url).host;
  } catch {
    return fallback;
  }
}

/** An issue's page on a Jira site (`https://team.atlassian.net`), or one of its comments there. */
export function issueUrl(site: string, key: string, commentId?: string) {
  const url = `${site}/browse/${encodeURIComponent(key)}`;
  return commentId
    ? `${url}?focusedCommentId=${encodeURIComponent(commentId)}`
    : url;
}
