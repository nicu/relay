import { randomBytes } from 'node:crypto';
import { generateAuthorizationUrl, getAccessibleResources } from 'jira.js';
import type { JiraAccount, JiraSite } from '../../shared/jira-connection';
import { listenForCallback } from './callback-server';
import { createSurfaceClient, type JiraClient } from './client';
import {
  CLIENT_REFUSED,
  JiraAuthError,
  SIGN_IN_EXPIRED,
  toJiraAuthError,
} from './errors';
import { AUTH_BROKER_URL, OAUTH_CLIENT_ID } from './oauth-config';
import { fetchAccount } from './profile';
import { countingFetch } from './requests';

// OAuth 2.0 (3LO) browser sign-in. Atlassian has no public-client flow, so
// the code exchange and every refresh go through the token broker
// (server/auth-broker, docs/auth-broker.md), which holds the client secret.

/** Loopback address the browser returns to; registered in the OAuth app. */
export const JIRA_CALLBACK_URL = 'http://127.0.0.1:47823/callback';

/** Requested on the consent page. `offline_access` yields the refresh token. */
export const JIRA_SCOPES = [
  'read:jira-work',
  'write:jira-work',
  'read:jira-user',
  'read:me',
  'offline_access',
];

const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
/** An access token this close to expiring is refreshed before use. */
const EXPIRY_MARGIN_MS = 60_000;

/** Atlassian's token answer, passed through by the broker. */
interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

/** A call to the broker: `/exchange` (a code) or `/refresh`. */
async function broker(
  path: '/exchange' | '/refresh',
  body: Record<string, string>,
): Promise<{ accessToken: string; refreshToken: string; expiresAt: number }> {
  let response: Response;
  try {
    response = await fetch(`${AUTH_BROKER_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new JiraAuthError(
      'network',
      "Couldn't reach Atlassian. Check your connection.",
      { cause: error },
    );
  }
  const tokens = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !tokens.access_token) {
    // Only Atlassian saying the grant is gone ends the sign-in; a bare 403
    // (a proxy, a firewall) keeps the token for the next try.
    // Atlassian answers a refresh token it no longer takes (revoked, or a
    // replaced one used too late) with `unauthorized_client`, "refresh_token
    // is invalid": the sign-in is over, not the client's setup.
    if (
      tokens.error === 'invalid_grant' ||
      (path === '/refresh' &&
        tokens.error === 'unauthorized_client' &&
        /refresh_token/i.test(tokens.error_description ?? ''))
    )
      throw new JiraAuthError('reauthorize', SIGN_IN_EXPIRED, {
        cause: tokens.error_description,
      });
    // No answer from Atlassian behind the broker: like a dropped connection,
    // the refresh may have happened, so it's asked again.
    if (response.status >= 500)
      throw new JiraAuthError(
        'network',
        `Atlassian didn’t answer (${response.status}). Try again in a moment.`,
      );
    if (
      tokens.error === 'invalid_client' ||
      tokens.error === 'unauthorized_client'
    )
      throw new JiraAuthError('invalid-client', CLIENT_REFUSED);
    throw new JiraAuthError(
      'unknown',
      tokens.error_description ??
        `The sign-in service answered ${response.status}.`,
    );
  }
  if (!tokens.refresh_token)
    throw new JiraAuthError(
      'unknown',
      'Atlassian returned no refresh token (offline_access missing).',
    );
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
  };
}

/**
 * Access tokens for a signed-in account. Hands out the current one, and
 * refreshes it through the broker when it's about to expire (one refresh
 * at a time). Atlassian rotates the refresh token on every refresh; the new
 * one is saved (`onRefreshToken`) before the new access token is used.
 *
 * A replaced refresh token still works for 10 minutes; used later, Atlassian
 * revokes every token of the sign-in. So a refresh that got no answer (it
 * may have rotated) is asked again within that window, and a new token that
 * couldn't be saved is kept in memory and saved again on the next use.
 */
export interface OAuthSession {
  accessToken(): Promise<string>;
}

/** Waits between tries of a refresh that got no answer: well inside 10 minutes. */
const REFRESH_RETRY_MS = [2_000, 10_000, 30_000, 60_000];

export function createOAuthSession(options: {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  onRefreshToken: (refreshToken: string) => void;
  /** The refresh token was refused (revoked, expired): sign in again. */
  onExpired?: (error: JiraAuthError) => void;
  /** Overrides `REFRESH_RETRY_MS` (tests). */
  retryDelaysMs?: readonly number[];
  /**
   * Its account has closed (a switch): no token is handed out or refreshed,
   * so a late request can't rotate the token the account uses when it opens
   * again, nor sign it out.
   */
  closed?: () => boolean;
}): OAuthSession {
  const retryDelays = options.retryDelaysMs ?? REFRESH_RETRY_MS;
  let refreshToken = options.refreshToken;
  let current =
    options.accessToken && options.expiresAt
      ? { token: options.accessToken, expiresAt: options.expiresAt }
      : null;
  let refreshing: Promise<string> | null = null;
  let unsaved = false;

  const save = () => {
    try {
      options.onRefreshToken(refreshToken);
      unsaved = false;
    } catch (error) {
      unsaved = true;
      console.warn(
        'The new Jira refresh token could not be saved; trying again on next use:',
        error,
      );
    }
  };

  const refresh = async () => {
    for (let tries = 0; ; tries++) {
      try {
        const tokens = await broker('/refresh', {
          refresh_token: refreshToken,
        });
        refreshToken = tokens.refreshToken;
        save();
        current = { token: tokens.accessToken, expiresAt: tokens.expiresAt };
        return tokens.accessToken;
      } catch (error) {
        const failure = toJiraAuthError(error);
        if (failure.code === 'network' && tries < retryDelays.length) {
          await new Promise((resolve) =>
            setTimeout(resolve, retryDelays[tries]),
          );
          continue;
        }
        if (failure.code === 'reauthorize') options.onExpired?.(failure);
        throw failure;
      }
    }
  };

  return {
    accessToken() {
      if (options.closed?.())
        return Promise.reject(
          new JiraAuthError('cancelled', 'This account is no longer open.'),
        );
      if (unsaved) save();
      if (current && current.expiresAt - EXPIRY_MARGIN_MS > Date.now())
        return Promise.resolve(current.token);
      refreshing ??= refresh().finally(() => {
        refreshing = null;
      });
      return refreshing;
    },
  };
}

/** A Jira Cloud REST v3 client for an OAuth session, through Atlassian's gateway. */
export function createOAuthClient(
  cloudId: string,
  session: OAuthSession,
): JiraClient {
  return createSurfaceClient({
    host: `https://api.atlassian.com/ex/jira/${cloudId}`,
    fetch: countingFetch,
    auth: { type: 'bearer', getToken: () => session.accessToken() },
  });
}

export interface SignInResult {
  site: JiraSite;
  account: JiraAccount;
  refreshToken: string;
  /**
   * Ready-to-use client, already holding a fresh access token. It keeps
   * refreshing for as long as the app runs: a second session started from
   * the same refresh token would send it again once this one rotated it.
   */
  client: JiraClient;
}

/** A Jira site an approval reaches: its cloud id is always known. */
export type ReachedSite = JiraSite & { cloudId: string };

export interface SignIn {
  /** Atlassian's consent page; open it in the system browser. */
  url: string;
  result: Promise<SignInResult>;
  cancel(): void;
}

/**
 * Starts an OAuth 2.0 (3LO) sign-in: listens on the loopback callback, then
 * exchanges the code through the broker, picks the Jira site and reads the
 * account. Rejects with `JiraAuthError` for every failure.
 */
export async function startSignIn(options: {
  /** Called when the browser returns, before the token exchange. */
  onApproved?: () => void;
  /** Called with every rotated refresh token after sign-in. */
  onRefreshToken: (refreshToken: string) => void;
  /** The refresh token was later refused: sign in again. */
  onExpired?: (error: JiraAuthError) => void;
  /** Its account has closed (`createOAuthSession`'s `closed`). */
  closed?: () => boolean;
  /**
   * Which of the Jira sites the approval reaches to sign in to (in
   * Atlassian's order); the first when not given. Throwing a
   * `JiraAuthError` ends the sign-in with its message.
   */
  pickSite?: (sites: ReachedSite[]) => ReachedSite;
}): Promise<SignIn> {
  const state = randomBytes(16).toString('hex');
  const listener = await listenForCallback({
    redirectUri: JIRA_CALLBACK_URL,
    state,
    timeoutMs: SIGN_IN_TIMEOUT_MS,
  });

  const url = generateAuthorizationUrl({
    clientId: OAUTH_CLIENT_ID,
    scopes: JIRA_SCOPES,
    redirectUri: JIRA_CALLBACK_URL,
    state,
    prompt: 'consent',
    audience: 'api.atlassian.com',
  });

  const result = (async (): Promise<SignInResult> => {
    try {
      const code = await listener.code;
      options.onApproved?.();
      const tokens = await broker('/exchange', {
        code,
        redirect_uri: JIRA_CALLBACK_URL,
      });
      const resources = await getAccessibleResources(tokens.accessToken);
      const sites: ReachedSite[] = resources
        .filter((entry) => entry.scopes.some((scope) => scope.includes('jira')))
        .map((entry) => ({
          cloudId: entry.id,
          name: entry.name,
          url: entry.url,
        }));
      if (sites.length === 0) {
        throw new JiraAuthError(
          'no-site',
          'This Atlassian account has no Jira site the app can reach.',
        );
      }
      const site = options.pickSite ? options.pickSite(sites) : sites[0];
      const session = createOAuthSession({
        ...tokens,
        onRefreshToken: options.onRefreshToken,
        onExpired: options.onExpired,
        closed: options.closed,
      });
      const client = createOAuthClient(site.cloudId, session);
      const account = await fetchAccount(tokens.accessToken, client);
      return { site, account, refreshToken: tokens.refreshToken, client };
    } catch (error) {
      throw toJiraAuthError(error);
    } finally {
      listener.close();
    }
  })();

  return { url, result, cancel: listener.close };
}
