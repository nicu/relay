import { randomBytes } from 'node:crypto';
import { generateAuthorizationUrl, getAccessibleResources } from 'jira.js';
import type { JiraAccount, JiraSite } from '../../shared/jira-connection';
import { listenForCallback } from './callback-server';
import { createSurfaceClient, type JiraClient } from './client';
import { JiraAuthError, toJiraAuthError } from './errors';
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
    if (tokens.error === 'invalid_grant' || response.status === 403)
      throw new JiraAuthError(
        'reauthorize',
        'Your Jira sign-in expired. Connect again.',
      );
    if (
      tokens.error === 'invalid_client' ||
      tokens.error === 'unauthorized_client'
    )
      throw new JiraAuthError(
        'invalid-client',
        'The sign-in service is misconfigured (client ID or secret).',
      );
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
 */
export interface OAuthSession {
  accessToken(): Promise<string>;
}

export function createOAuthSession(options: {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  onRefreshToken: (refreshToken: string) => void;
  /** The refresh token was refused (revoked, expired): sign in again. */
  onExpired?: (error: JiraAuthError) => void;
}): OAuthSession {
  let refreshToken = options.refreshToken;
  let current =
    options.accessToken && options.expiresAt
      ? { token: options.accessToken, expiresAt: options.expiresAt }
      : null;
  let refreshing: Promise<string> | null = null;

  const refresh = async () => {
    try {
      const tokens = await broker('/refresh', { refresh_token: refreshToken });
      refreshToken = tokens.refreshToken;
      options.onRefreshToken(tokens.refreshToken);
      current = { token: tokens.accessToken, expiresAt: tokens.expiresAt };
      return tokens.accessToken;
    } catch (error) {
      const failure = toJiraAuthError(error);
      if (failure.code === 'reauthorize') options.onExpired?.(failure);
      throw failure;
    }
  };

  return {
    accessToken() {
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
  /** Ready-to-use client, already holding a fresh access token. */
  client: JiraClient;
}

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
      const resource = resources.find((entry) =>
        entry.scopes.some((scope) => scope.includes('jira')),
      );
      if (!resource) {
        throw new JiraAuthError(
          'no-site',
          'This Atlassian account has no Jira site the app can reach.',
        );
      }
      const site: JiraSite = {
        cloudId: resource.id,
        name: resource.name,
        url: resource.url,
      };
      const session = createOAuthSession({
        ...tokens,
        onRefreshToken: options.onRefreshToken,
      });
      const client = createOAuthClient(resource.id, session);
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
