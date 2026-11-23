import { isApiError, isNetworkError, isOAuthError } from 'jira.js';

export type JiraAuthErrorCode =
  /** API token: the email/token pair was rejected. */
  | 'invalid-credentials'
  /** API token: no Jira site answers at that address. */
  | 'invalid-site'
  /** Another app holds the callback port. */
  | 'port-in-use'
  /** The user declined on Atlassian's consent page. */
  | 'access-denied'
  /** Atlassian rejected the client ID or secret. */
  | 'invalid-client'
  /** The refresh token is expired or revoked: sign in again. */
  | 'reauthorize'
  /** The account can reach no Jira site. */
  | 'no-site'
  | 'cancelled'
  | 'timeout'
  | 'network'
  | 'unknown';

/** What a sign-in that Atlassian no longer takes says (sign-in.ts). */
export const SIGN_IN_EXPIRED = 'Your Jira sign-in expired. Connect again.';
/** What the broker says when Atlassian turns down the app's client id or secret. */
export const CLIENT_REFUSED =
  'The sign-in service is misconfigured (client ID or secret).';
const CLIENT_REJECTED = 'Atlassian rejected the client ID or secret.';

/**
 * A change's error that was the sign-in's, not Jira's: no request reached
 * Jira, so it waits for sign-in rather than counting as refused.
 */
export const isSignInMessage = (message: string) =>
  [SIGN_IN_EXPIRED, CLIENT_REFUSED, CLIENT_REJECTED].includes(message);

/**
 * Jira refused what was asked (a 4xx), which another way of asking may get
 * round: never a failure, sign-in (401) or a rate limit (429), which asking
 * again at once would only repeat.
 */
export const isRefusal = (error: unknown) =>
  isApiError(error) &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401 &&
  error.status !== 429;

export class JiraAuthError extends Error {
  constructor(
    readonly code: JiraAuthErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'JiraAuthError';
  }
}

/** Normalises anything thrown during sign-in or token refresh. */
export function toJiraAuthError(error: unknown): JiraAuthError {
  if (error instanceof JiraAuthError) return error;
  if (isOAuthError(error)) {
    if (
      error.error === 'invalid_client' ||
      error.error === 'unauthorized_client' ||
      error.status === 401
    ) {
      return new JiraAuthError('invalid-client', CLIENT_REJECTED, {
        cause: error,
      });
    }
    if (error.reauthorizationRequired || error.error === 'invalid_grant') {
      return new JiraAuthError('reauthorize', SIGN_IN_EXPIRED, {
        cause: error,
      });
    }
  }
  if (isNetworkError(error)) {
    return new JiraAuthError(
      'network',
      "Couldn't reach Atlassian. Check your connection.",
      {
        cause: error,
      },
    );
  }
  return new JiraAuthError(
    'unknown',
    error instanceof Error ? error.message : String(error),
    {
      cause: error,
    },
  );
}

/**
 * Jira refused a field because the issue's edit screen doesn't have it
 * ("Field 'reporter' cannot be set. It is not on the appropriate screen"):
 * asking again can't work.
 */
export function isOffScreenRefusal(error: unknown) {
  if (!isApiError(error) || error.status !== 400) return false;
  const body = error.body as { errors?: Record<string, unknown> } | undefined;
  return Object.values(body?.errors ?? {}).some(
    (message) => typeof message === 'string' && isOffScreenMessage(message),
  );
}

/** Jira's words for a field the issue's screen lacks, as a change keeps them. */
export const isOffScreenMessage = (message: string) =>
  /not on the appropriate screen/i.test(message);

/** The user-facing reason Jira refused a write. */
export function jiraMessage(error: unknown): string {
  if (isApiError(error)) {
    const body = error.body as
      | { errorMessages?: unknown; errors?: Record<string, unknown> }
      | undefined;
    const messages = [
      ...(Array.isArray(body?.errorMessages) ? body.errorMessages : []),
      ...Object.values(body?.errors ?? {}),
    ].filter((m): m is string => typeof m === 'string' && m.trim() !== '');
    if (messages.length) return messages.join(' ');
    if (error.status === 403) return 'Jira says you aren’t allowed to do this.';
    if (error.status === 404) return 'Jira can’t find the issue any more.';
    return `Jira refused it (${error.status}).`;
  }
  return error instanceof Error ? error.message : String(error);
}
