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
 * Where the browser lands after the callback: the code-free page that says
 * sign-in worked, so the authorization code isn't left in the tab's history.
 */
const DONE_PATH = '/done';
/** How long the server waits for the browser to follow that redirect. */
const DONE_GRACE_MS = 5_000;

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

  // A code arrived: /done shows the success page, and the server stays up
  // until the browser has loaded it.
  let received = false;
  let stopped = false;
  let grace: NodeJS.Timeout | undefined;

  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? '/', target);
    const reply = (status: number, title: string, body: string) =>
      response
        .writeHead(status, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        .end(PAGE(title, body));

    // Only the browser coming back to the address it was sent to: a page
    // elsewhere whose name now points here (DNS rebinding) is refused, and
    // the sign-in goes on.
    if (request.headers.host !== target.host) {
      response.writeHead(421).end();
      return;
    }
    if (url.pathname === DONE_PATH && received) {
      response.on('finish', stop);
      reply(
        200,
        "You're connected",
        'You can close this tab and return to Relay.',
      );
      return;
    }
    if (url.pathname !== target.pathname) {
      response.writeHead(404).end();
      return;
    }
    const params = url.searchParams;

    // Any page can send the browser here: one without the state this
    // sign-in sent gets a 400 and the sign-in waits on, so it can't end it.
    if (params.get('state') !== options.state) {
      reply(400, 'Sign-in link expired', 'Start again from Relay.');
      return;
    }
    const error = params.get('error');
    if (error) {
      reply(
        200,
        'Sign-in cancelled',
        'You can close this tab and return to Relay.',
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
    // Redirected to a page without the code, so the browser's history
    // keeps no copy of it.
    received = true;
    response
      .writeHead(303, { Location: DONE_PATH, 'Cache-Control': 'no-store' })
      .end();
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

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    clearTimeout(grace);
    server.close();
    server.closeAllConnections();
  }

  const close = () => {
    clearTimeout(timer);
    if (!settled)
      rejectCode(new JiraAuthError('cancelled', 'Sign-in was cancelled.'));
    if (!received) stop();
    else if (!stopped && !grace) {
      grace = setTimeout(stop, DONE_GRACE_MS);
      grace.unref();
    }
  };
  code.finally(close).catch(() => undefined);

  return { code, close };
}
