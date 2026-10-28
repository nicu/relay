// An OAuth access token kept in memory only: handed out while it's fresh,
// refreshed (one refresh at a time) when it's about to expire or was
// refused. Jira's sign-in (jira/sign-in.ts, through its broker) and
// Gmail's (mail/gmail/oauth.ts, straight to Google) share it; each brings
// its own refresh.

/** An access token this close to expiring is refreshed before use. */
const EXPIRY_MARGIN_MS = 60_000;

export interface AccessToken {
  token: string;
  /** Epoch ms. */
  expiresAt: number;
}

export interface TokenSession {
  accessToken(): Promise<string>;
  /** The server refused the token: the next `accessToken` refreshes. */
  invalidate(): void;
}

export function createTokenSession(options: {
  refresh: () => Promise<AccessToken>;
  /** A token already in hand (fresh from sign-in). */
  current?: AccessToken;
}): TokenSession {
  let current = options.current ?? null;
  let refreshing: Promise<string> | null = null;
  return {
    accessToken() {
      if (current && current.expiresAt - EXPIRY_MARGIN_MS > Date.now())
        return Promise.resolve(current.token);
      refreshing ??= options
        .refresh()
        .then((next) => {
          current = next;
          return next.token;
        })
        .finally(() => {
          refreshing = null;
        });
      return refreshing;
    },
    invalidate() {
      current = null;
    },
  };
}
