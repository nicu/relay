import http from 'node:http';
import { JiraAuthError } from './errors';

export interface CallbackListener {
  /** Resolves with the authorization code once the browser comes back. */
  code: Promise<string>;
  close(): void;
}

const PAGE = (title: string, body: string) => `<!doctype html>
<meta charset="utf-8"><title>${title}</title>
<body style="font:15px system-ui,sans-serif;display:grid;place-items:center;height:90vh;margin:0;text-align:center">
<div><h1 style="font-size:20px;margin:0 0 8px">${title}</h1><p style="margin:0;opacity:.7">${body}</p></div>`;

/**
 * Serves the OAuth redirect URI on loopback for the duration of one sign-in.
 * Rejects with `port-in-use` before returning if the port is taken.
 */
export async function listenForCallback(options: {
  redirectUri: string;
  state: string;
  timeoutMs: number;
}): Promise<CallbackListener> {
  const target = new URL(options.redirectUri);
  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: JiraAuthError) => void;
  let settled = false;
  const code = new Promise<string>((resolve, reject) => {
    resolveCode = (value) => {
      settled = true;
      resolve(value);
    };
    rejectCode = (error) => {
      settled = true;
      reject(error);
    };
  });
  // The caller may never await `code` (for example after cancel).
  code.catch(() => undefined);

  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', target);
    if (url.pathname !== target.pathname) {
      response.writeHead(404).end();
      return;
    }
    const params = url.searchParams;
    const reply = (status: number, title: string, body: string) =>
      response
        .writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' })
        .end(PAGE(title, body));

    if (params.get('state') !== options.state) {
      reply(400, 'Sign-in link expired', 'Start again from JiraAssistant.');
      rejectCode(
        new JiraAuthError(
          'state-mismatch',
          'The sign-in response did not match. Try again.',
        ),
      );
      return;
    }
    const error = params.get('error');
    if (error) {
      reply(
        200,
        'Sign-in cancelled',
        'You can close this tab and return to JiraAssistant.',
      );
      rejectCode(
        error === 'access_denied'
          ? new JiraAuthError(
              'access-denied',
              'Access was not approved in the browser.',
            )
          : new JiraAuthError(
              'unknown',
              params.get('error_description') ?? error,
            ),
      );
      return;
    }
    const value = params.get('code');
    if (!value) {
      reply(400, 'Sign-in failed', 'Atlassian sent no authorization code.');
      rejectCode(
        new JiraAuthError('unknown', 'Atlassian sent no authorization code.'),
      );
      return;
    }
    reply(
      200,
      "You're connected",
      'You can close this tab and return to JiraAssistant.',
    );
    resolveCode(value);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(
        error.code === 'EADDRINUSE'
          ? new JiraAuthError(
              'port-in-use',
              `Port ${target.port} is in use by another app, so the browser can't return here.`,
            )
          : error,
      );
    });
    server.listen(Number(target.port), target.hostname, resolve);
  });

  const timer = setTimeout(
    () =>
      rejectCode(new JiraAuthError('timeout', 'Sign-in timed out. Try again.')),
    options.timeoutMs,
  );

  const close = () => {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    if (!settled)
      rejectCode(new JiraAuthError('cancelled', 'Sign-in was cancelled.'));
  };
  code.finally(close).catch(() => undefined);

  return { code, close };
}
