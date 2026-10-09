import { randomBytes } from 'node:crypto';
import {
  exchangeAuthorizationCode,
  generateAuthorizationUrl,
  getAccessibleResources,
} from 'jira.js';
import type { JiraAccount, JiraSite } from '../../shared/jira-connection';
import { listenForCallback } from './callback-server';
import { createJiraClient, type JiraClient } from './client';
import { JiraAuthError, toJiraAuthError } from './errors';
import { fetchAccount } from './profile';

// OAuth 2.0 (3LO) browser sign-in. Not wired to the UI yet: it needs the
// client secret, which will live in a token broker service rather than in the
// app (docs/data-layer.md). The API-token flow (api-token.ts) is used today.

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
 * exchanges the code, picks the Jira site and reads the account.
 * Rejects with `JiraAuthError` for every failure.
 */
export async function startSignIn(options: {
  clientId: string;
  clientSecret: string;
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
    clientId: options.clientId,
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
      const tokens = await exchangeAuthorizationCode({
        clientId: options.clientId,
        clientSecret: options.clientSecret,
        code,
        redirectUri: JIRA_CALLBACK_URL,
      });
      if (!tokens.refreshToken) {
        throw new JiraAuthError(
          'unknown',
          'Atlassian returned no refresh token (offline_access missing).',
        );
      }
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
      const client = createJiraClient(
        {
          clientId: options.clientId,
          clientSecret: options.clientSecret,
          cloudId: resource.id,
          refreshToken: tokens.refreshToken,
          accessToken: tokens.accessToken,
          expiresAt: Date.now() + tokens.expiresIn * 1000,
        },
        options.onRefreshToken,
      );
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
