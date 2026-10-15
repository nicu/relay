// OAuth 2.0 (3LO) token broker for JiraAssistant (docs/auth-broker.md).
// Atlassian has no public-client/PKCE flow, so the code exchange and every
// refresh need the client secret. This Worker holds it and does only those two
// calls; it stores nothing and never logs bodies (they carry tokens).

interface Env {
  CLIENT_ID: string;
  CLIENT_SECRET: string;
}

const TOKEN_URL = 'https://auth.atlassian.com/oauth/token';

/** The app's loopback callback (src/main/jira/sign-in.ts, JIRA_CALLBACK_URL). */
const REDIRECT_URI = 'http://127.0.0.1:47823/callback';

type Grant =
  | { grant_type: 'authorization_code'; code: string; redirect_uri: string }
  | { grant_type: 'refresh_token'; refresh_token: string };

function grantFor(path: string, body: Record<string, unknown>): Grant | null {
  if (path === '/exchange') {
    if (typeof body.code !== 'string' || body.redirect_uri !== REDIRECT_URI) {
      return null;
    }
    return {
      grant_type: 'authorization_code',
      code: body.code,
      redirect_uri: REDIRECT_URI,
    };
  }
  if (path === '/refresh') {
    if (typeof body.refresh_token !== 'string') return null;
    return { grant_type: 'refresh_token', refresh_token: body.refresh_token };
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    let body: Record<string, unknown>;
    try {
      body = await request.json();
    } catch {
      return new Response(null, { status: 400 });
    }

    const grant = grantFor(new URL(request.url).pathname, body);
    if (!grant) return new Response(null, { status: 400 });

    // Atlassian's answer is passed through as is: tokens on success, its own
    // error JSON otherwise. A refresh rotates the refresh token; the app saves
    // the new one before using the new access token.
    const response = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...grant,
        client_id: env.CLIENT_ID,
        client_secret: env.CLIENT_SECRET,
      }),
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });
  },
};
