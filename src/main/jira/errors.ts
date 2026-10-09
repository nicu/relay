import { isNetworkError, isOAuthError } from 'jira.js';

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
  /** The callback did not carry the state we sent. */
  | 'state-mismatch'
  /** The account can reach no Jira site. */
  | 'no-site'
  | 'cancelled'
  | 'timeout'
  | 'network'
  | 'unknown';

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
      return new JiraAuthError(
        'invalid-client',
        'Atlassian rejected the client ID or secret.',
        {
          cause: error,
        },
      );
    }
    if (error.reauthorizationRequired || error.error === 'invalid_grant') {
      return new JiraAuthError(
        'reauthorize',
        'Your Jira sign-in expired. Connect again.',
        {
          cause: error,
        },
      );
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
