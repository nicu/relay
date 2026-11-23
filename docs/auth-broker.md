# Auth broker setup

The token broker is a Cloudflare Worker in `server/auth-broker/`. It holds the OAuth app's `client_secret` and only exchanges and refreshes tokens (`POST /exchange`, `POST /refresh`).

- **Limits**: each client IP (`CF-Connecting-IP`) gets 30 requests a minute through the Workers rate limiting binding `RATE_LIMITER` (`ratelimits` in `wrangler.jsonc`), checked first; over it the answer is `429`. Bodies over 8 KB get `413`; a `code` or `refresh_token` that is empty or over 4096 characters, or an `/exchange` with another `redirect_uri`, gets `400`.
- **The code in the browser**: the loopback server (`src/main/jira/callback-server.ts`) answers the callback carrying `code` and `state` with a `303` to `/done`, a page without them, so the tab's history keeps no code. It checks `state` first and stays up until `/done` is loaded (at most 5 s after the code arrives).
- **No PKCE**: Atlassian's OAuth 2.0 (3LO) has no PKCE, so nothing binds a code to the app that started the sign-in. Whoever reads a code before it is used (another local process on the callback port, a browser extension, a copied URL) can redeem it through the broker within the code's short lifetime, since the broker can't tell them apart from the app. The fixed loopback `redirect_uri`, the `state` check and the redirect to `/done` keep that window small.

## Refreshes

An access token lasts an hour; the app refreshes it only when a request needs one (`createOAuthSession`, `src/main/jira/sign-in.ts`). Atlassian rotates the refresh token on every refresh; it lapses after 90 days unused and 365 days in all. A replaced refresh token still works for 10 minutes, and used after that it revokes every token of the sign-in. So:

- **One session per sign-in**: the client from sign-in keeps refreshing; a second session holding the same token would send it again once the first rotated it.
- **No answer is not a refusal**: a refresh that fails to connect or gets a 5xx may have rotated the token, so it's asked again with the same one within a couple of minutes.
- **Only a refused token ends the sign-in**: `invalid_grant`, or `unauthorized_client` with "refresh_token is invalid" (what Atlassian answers a revoked token, or a replaced one used too late), logged with Atlassian's reason. Any other `unauthorized_client` or `invalid_client` is the client's setup. A bare 403, a 429 or anything else keeps the token for the next try.
- **A new token that can't be saved** (locked keychain) stays in memory and is saved again on the next use.

## Trade-off

The broker holds the `client_secret` so the app doesn't, but it exchanges and refreshes for anyone who calls it: the OAuth client is effectively public. With no PKCE on Atlassian's side, a stolen authorization code (while it lives, minutes) or a stolen refresh token (until it's rotated or revoked) can be redeemed through the broker as easily as by the app. What limits it:

- **Pinned redirect**: `/exchange` accepts only `JIRA_CALLBACK_URL`, and Atlassian issues codes only to the callback URL registered for the app, so codes are only ever sent to `127.0.0.1` on this machine.
- **Loopback callback with `state`**: the callback server runs only while a sign-in waits, takes a code only with the `state` it sent (a wrong one gets 400 and can't end the sign-in), refuses other `Host`s (DNS rebinding) and redirects the browser to a code-free page.
- **Rate limit and size limits**: 30 requests a minute per IP, small bodies, short fields, so the broker can't be used to grind through codes or tokens.
- **Refresh tokens stay in the OS credential store** in main, never in SQLite or a window; Atlassian rotates them on each refresh, so a copied one stops working once the app refreshes.

What would close it: PKCE (if Atlassian adds it), or the broker binding a code to a per-install secret, which a stolen code alone wouldn't have.

## 1. Atlassian OAuth app

At developer.atlassian.com/console/myapps:

1. Create › OAuth 2.0 integration.
2. Permissions › Jira API: add the scopes in `JIRA_SCOPES` (`src/main/jira/sign-in.ts`).
3. Authorization › OAuth 2.0 (3LO): callback URL `http://127.0.0.1:47823/callback` (`JIRA_CALLBACK_URL`).
4. Distribution: Sharing, with the vendor and privacy details.
5. Settings: copy the Client ID and Secret.

## 2. Cloudflare Worker

From `server/auth-broker/`:

1. `npx wrangler login`
2. `npx wrangler secret put CLIENT_ID`
3. `npx wrangler secret put CLIENT_SECRET`
4. `npx wrangler deploy`, which prints the broker URL.
5. Check: `curl -i -X POST <url>/refresh -d '{}'` returns `400`; a `GET` returns `405`.

The rate limit is deployed with the Worker (needs Wrangler 4.36 or later). Its `namespace_id` must be unique among the account's rate limiting bindings.

## 3. The app

In `src/main/jira/oauth-config.ts`, set `OAUTH_CLIENT_ID` (the Atlassian app's Client ID) and `AUTH_BROKER_URL` (the Worker's URL, no trailing slash). Neither is a secret. Until both are set, setup offers the API token only.

## Rotating the secret

1. Generate a new secret in the Atlassian console.
2. `npx wrangler secret put CLIENT_SECRET`
