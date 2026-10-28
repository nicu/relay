// Gmail's sign-in (docs/plans/email.md › Connection and security): the
// system browser, the authorization code with PKCE (S256) and a loopback
// redirect to a random port on 127.0.0.1, `state` checked, `gmail.readonly`
// only. Straight to Google, no broker: a desktop client's "secret" isn't
// confidential. The refresh token goes to the keychain (features/mail.ts),
// the access token stays in memory (oauth/token-session.ts). Nothing here
// logs a token.

import { createHash, randomBytes } from 'node:crypto';
import type { MailClientSource } from '../../../shared/mail';
import { listenForCallback } from '../../jira/callback-server';
import type { AccessToken } from '../../oauth/token-session';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** A Desktop OAuth client: its id, and the "secret" Google issues with it. */
export interface GoogleClient {
  id: string;
  secret: string;
}

const buildSetting = (value: string | undefined) => (value ?? '').trim();

/** The client this build ships with (vite.main.config.mts); empty when none was given. */
export const BUILD_CLIENT: GoogleClient = {
  id: buildSetting(
    typeof __RELAY_GOOGLE_CLIENT_ID__ === 'string'
      ? __RELAY_GOOGLE_CLIENT_ID__
      : undefined,
  ),
  secret: buildSetting(
    typeof __RELAY_GOOGLE_CLIENT_SECRET__ === 'string'
      ? __RELAY_GOOGLE_CLIENT_SECRET__
      : undefined,
  ),
};

/** The Workspace domain the build's client is for (`example.com`); empty: any. */
export const BUILD_DOMAIN = buildSetting(
  typeof __RELAY_GOOGLE_DOMAIN__ === 'string'
    ? __RELAY_GOOGLE_DOMAIN__
    : undefined,
)
  .toLowerCase()
  .replace(/^@/, '');

/**
 * The client sign-in uses: Settings' override, else the build's. The
 * build's domain applies only to the build's client.
 */
export function googleClient(
  override: { clientId: string; clientSecret: string },
  build: GoogleClient = BUILD_CLIENT,
  domain: string = BUILD_DOMAIN,
): { source: MailClientSource; client: GoogleClient | null; domain: string } {
  if (override.clientId) {
    return {
      source: 'override',
      client: { id: override.clientId, secret: override.clientSecret },
      domain: '',
    };
  }
  return build.id
    ? { source: 'build', client: build, domain }
    : { source: 'none', client: null, domain: '' };
}

const base64Url = (bytes: Buffer) => bytes.toString('base64url');

/** A PKCE verifier (43 characters) and its S256 challenge. */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = base64Url(randomBytes(32));
  const challenge = base64Url(createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

/** Google's consent page for one sign-in. */
export function authorizationUrl(options: {
  client: GoogleClient;
  redirectUri: string;
  state: string;
  challenge: string;
  /** The address signed in before (signing in again). */
  loginHint?: string;
  /** Only a hint to Google's account picker; the domain is checked after. */
  domain?: string;
}): string {
  const url = new URL(AUTH_URL);
  const params = url.searchParams;
  params.set('client_id', options.client.id);
  params.set('redirect_uri', options.redirectUri);
  params.set('response_type', 'code');
  params.set('scope', GMAIL_SCOPE);
  params.set('state', options.state);
  params.set('code_challenge', options.challenge);
  params.set('code_challenge_method', 'S256');
  // A refresh token, which Google gives only with consent asked again.
  params.set('access_type', 'offline');
  params.set('prompt', 'consent');
  if (options.loginHint) params.set('login_hint', options.loginHint);
  if (options.domain) params.set('hd', options.domain);
  return url.toString();
}

/** Google refused the stored sign-in (revoked, expired): sign in again. */
export class GoogleSignInExpired extends Error {
  constructor() {
    super('Sign in to Gmail again');
    this.name = 'GoogleSignInExpired';
  }
}

interface TokenAnswer {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface Tokens extends AccessToken {
  /** Only on sign-in (and if Google ever rotates it). */
  refreshToken?: string;
  scope: string;
}

type Fetch = typeof fetch;

/** POSTs a form to Google's token endpoint; its answer, or why not in words. */
async function tokenRequest(
  fetchImpl: Fetch,
  form: Record<string, string>,
): Promise<Tokens> {
  let response: Response;
  try {
    response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    throw new Error('Can’t reach Google. Check your connection.');
  }
  const answer = (await response.json().catch(() => ({}))) as TokenAnswer;
  if (!response.ok || !answer.access_token) {
    if (answer.error === 'invalid_grant') throw new GoogleSignInExpired();
    if (
      answer.error === 'invalid_client' ||
      answer.error === 'unauthorized_client'
    ) {
      throw new Error(
        'Google refused Relay’s OAuth client. Check the client ID and secret in Settings › Mail › Advanced, or ask your admin.',
      );
    }
    throw new Error(
      `Google’s sign-in failed${answer.error_description ? `: ${answer.error_description.slice(0, 200)}` : ` (${response.status}).`}`,
    );
  }
  return {
    token: answer.access_token,
    expiresAt: Date.now() + (answer.expires_in ?? 3600) * 1000,
    ...(answer.refresh_token ? { refreshToken: answer.refresh_token } : {}),
    scope: answer.scope ?? '',
  };
}

/** The client's form fields: the secret only when there is one. */
const clientForm = (client: GoogleClient) => ({
  client_id: client.id,
  ...(client.secret ? { client_secret: client.secret } : {}),
});

/** Trades the browser's code (and the PKCE verifier) for tokens. */
export function exchangeCode(options: {
  client: GoogleClient;
  code: string;
  verifier: string;
  redirectUri: string;
  fetch?: Fetch;
}): Promise<Tokens> {
  return tokenRequest(options.fetch ?? fetch, {
    ...clientForm(options.client),
    grant_type: 'authorization_code',
    code: options.code,
    code_verifier: options.verifier,
    redirect_uri: options.redirectUri,
  });
}

/** A new access token for the refresh token; `GoogleSignInExpired` when refused. */
export function refreshAccess(options: {
  client: GoogleClient;
  refreshToken: string;
  fetch?: Fetch;
}): Promise<Tokens> {
  return tokenRequest(options.fetch ?? fetch, {
    ...clientForm(options.client),
    grant_type: 'refresh_token',
    refresh_token: options.refreshToken,
  });
}

/**
 * Revokes the grant at Google (the refresh token and every access token
 * from it). True when Google confirmed, or the token was no longer valid.
 */
export async function revokeToken(
  token: string,
  fetchImpl: Fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetchImpl(REVOKE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    // 400 `invalid_token`: already revoked or expired.
    return response.ok || response.status === 400;
  } catch {
    return false;
  }
}

/** Why an address is refused for a domain, in plain words; null when it's fine. */
export function domainRefusal(address: string, domain: string): string | null {
  if (!domain) return null;
  const at = address.toLowerCase().slice(address.lastIndexOf('@') + 1);
  return at === domain
    ? null
    : `Relay reads mail of ${domain} accounts only, and ${address} isn’t one. Sign in with your ${domain} account.`;
}

/** Did Google grant `gmail.readonly`, and nothing that writes? */
export const grantsReadOnly = (scope: string) => {
  const granted = scope.split(/\s+/).filter(Boolean);
  return (
    granted.includes(GMAIL_SCOPE) &&
    granted.every(
      (s) => s === GMAIL_SCOPE || !s.startsWith('https://www.googleapis.com/'),
    )
  );
};

export interface GoogleSignIn {
  /** Google's consent page; open it in the system browser. */
  url: string;
  /** The tokens, once the browser came back and the code was exchanged. */
  result: Promise<Tokens & { refreshToken: string }>;
  cancel(): void;
}

/**
 * Starts a sign-in: listens on a free loopback port, then exchanges the
 * code. Rejects with the reason in words (cancelled: `Sign-in was cancelled.`).
 */
export async function startGoogleSignIn(options: {
  client: GoogleClient;
  loginHint?: string;
  domain?: string;
  fetch?: Fetch;
}): Promise<GoogleSignIn> {
  const state = randomBytes(16).toString('hex');
  const { verifier, challenge } = pkcePair();
  const listener = await listenForCallback({
    redirectUri: 'http://127.0.0.1:0',
    state,
    timeoutMs: SIGN_IN_TIMEOUT_MS,
    provider: 'Google',
  });
  const url = authorizationUrl({
    client: options.client,
    redirectUri: listener.redirectUri,
    state,
    challenge,
    ...(options.loginHint ? { loginHint: options.loginHint } : {}),
    ...(options.domain ? { domain: options.domain } : {}),
  });
  const result = (async () => {
    const code = await listener.code;
    const tokens = await exchangeCode({
      client: options.client,
      code,
      verifier,
      redirectUri: listener.redirectUri,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
    if (!tokens.refreshToken) {
      throw new Error('Google sent no refresh token. Try signing in again.');
    }
    if (!grantsReadOnly(tokens.scope)) {
      await revokeToken(tokens.refreshToken, options.fetch);
      throw new Error(
        'Google didn’t grant read-only access to Gmail. Tick “View your email messages and settings” when signing in.',
      );
    }
    return { ...tokens, refreshToken: tokens.refreshToken };
  })();
  result.catch(() => undefined);
  return { url, result, cancel: () => listener.close() };
}
