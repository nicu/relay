// OAuth 2.0 (3LO) token broker for Relay (docs/auth-broker.md).
// Atlassian has no public-client/PKCE flow, so the code exchange and every
// refresh need the client secret. This Worker holds it and does only those two
// calls; it stores nothing and never logs bodies (they carry tokens). Each
// client IP gets a few requests a minute (RATE_LIMITER) and bodies are capped.

/** The Workers rate limiting binding (`ratelimits` in wrangler.jsonc). */
interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

interface Env {
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  /** Requests per client IP, set in wrangler.jsonc. */
  RATE_LIMITER: RateLimit;
}

const TOKEN_URL = 'https://auth.atlassian.com/oauth/token';

/** The app's loopback callback (src/main/jira/sign-in.ts, JIRA_CALLBACK_URL). */
const REDIRECT_URI = 'http://127.0.0.1:47823/callback';

/** Request bodies above this are refused with 413. */
const MAX_BODY_BYTES = 8 * 1024;

/** The longest code or refresh token accepted (Atlassian's are about 1–2 KB). */
const MAX_TOKEN_LENGTH = 4096;

const isToken = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= MAX_TOKEN_LENGTH;

/** The body as text, or null if it is larger than `max` bytes. */
async function readBody(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

type Grant =
  | { grant_type: 'authorization_code'; code: string; redirect_uri: string }
  | { grant_type: 'refresh_token'; refresh_token: string };

function grantFor(path: string, body: Record<string, unknown>): Grant | null {
  if (path === '/exchange') {
    if (!isToken(body.code) || body.redirect_uri !== REDIRECT_URI) {
      return null;
    }
    return {
      grant_type: 'authorization_code',
      code: body.code,
      redirect_uri: REDIRECT_URI,
    };
  }
  if (path === '/refresh') {
    if (!isToken(body.refresh_token)) return null;
    return { grant_type: 'refresh_token', refresh_token: body.refresh_token };
  }
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405 });

    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const { success } = await env.RATE_LIMITER.limit({ key: ip });
    if (!success) {
      return new Response(null, {
        status: 429,
        headers: { 'Retry-After': '60' },
      });
    }

    const text = await readBody(request, MAX_BODY_BYTES);
    if (text === null) return new Response(null, { status: 413 });

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return new Response(null, { status: 400 });
      }
      body = parsed as Record<string, unknown>;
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
