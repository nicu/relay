# Auth broker setup

The token broker is a Cloudflare Worker in `server/auth-broker/`. It holds the OAuth app's `client_secret` and only exchanges and refreshes tokens (`POST /exchange`, `POST /refresh`).

- **Limits**: each client IP (`CF-Connecting-IP`) gets 30 requests a minute through the Workers rate limiting binding `RATE_LIMITER` (`ratelimits` in `wrangler.jsonc`), checked first; over it the answer is `429`. Bodies over 8 KB get `413`; a `code` or `refresh_token` that is empty or over 4096 characters, or an `/exchange` with another `redirect_uri`, gets `400`.
- **The code in the browser**: the loopback server (`src/main/jira/callback-server.ts`) answers the callback carrying `code` and `state` with a `303` to `/done`, a page without them, so the tab's history keeps no code. It checks `state` first and stays up until `/done` is loaded (at most 5 s after the code arrives).
- **No PKCE**: Atlassian's OAuth 2.0 (3LO) has no PKCE, so nothing binds a code to the app that started the sign-in. Whoever reads a code before it is used (another local process on the callback port, a browser extension, a copied URL) can redeem it through the broker within the code's short lifetime, since the broker can't tell them apart from the app. The fixed loopback `redirect_uri`, the `state` check and the redirect to `/done` keep that window small.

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
