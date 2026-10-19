# Auth broker setup

The token broker is a Cloudflare Worker in `server/auth-broker/`. It holds the OAuth app's `client_secret` and only exchanges and refreshes tokens (`POST /exchange`, `POST /refresh`).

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
6. Rate limiting: Cloudflare's rate-limiting binding on the Worker, or a WAF rate-limiting rule on a custom domain.

## 3. The app

In `src/main/jira/oauth-config.ts`, set `OAUTH_CLIENT_ID` (the Atlassian app's Client ID) and `AUTH_BROKER_URL` (the Worker's URL, no trailing slash). Neither is a secret. Until both are set, setup offers the API token only.

## Rotating the secret

1. Generate a new secret in the Atlassian console.
2. `npx wrangler secret put CLIENT_SECRET`
