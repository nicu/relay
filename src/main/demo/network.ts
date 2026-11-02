// What demo mode lets the app reach over the network: nothing, or only a fake
// Jira on this machine (RELAY_DEMO_JIRA, e2e/fake-jira/). Electron-free, so
// the Assistant's worker guards itself the same way (assistant/worker.ts).

import http from 'node:http';
import https from 'node:https';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * The fake Jira's origin, from RELAY_DEMO_JIRA: an http(s) address on this
 * machine. Anything else is null, so no setting can point the demo at a
 * real site.
 */
export function fakeJiraOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    return web && LOOPBACK.has(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}

/** Whether a URL leaves the machine's own files and schemes. */
const onTheNetwork = (url: URL) =>
  ['http:', 'https:', 'ws:', 'wss:', 'ftp:'].includes(url.protocol);

/**
 * What demo mode may reach: what isn't on the network (the app's bundle,
 * files, images), and the hosts in `hosts` (origins, or `loopback` for any
 * port on this machine).
 */
export function demoAllows(hosts: readonly string[]) {
  return (target: string | URL) => {
    let url: URL;
    try {
      url = new URL(String(target));
    } catch {
      return false;
    }
    if (!onTheNetwork(url)) return true;
    return hosts.some((host) =>
      host === 'loopback' ? LOOPBACK.has(url.hostname) : url.origin === host,
    );
  };
}

export type Allows = ReturnType<typeof demoAllows>;

/** The error an unknown host gives, so every caller takes it as offline. */
export function unreachable(target: string) {
  let host = target;
  try {
    host = new URL(target).host;
  } catch {
    // Named as given.
  }
  return Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), {
      code: 'ENOTFOUND',
    }),
  });
}

const urlOf = (input: string | URL | Request) =>
  typeof input === 'object' && 'url' in input ? input.url : String(input);

/** A `fetch` (Node's, Electron's `net` or a session's) that reaches only what `allows` lets through. */
export function guardFetch<Init>(
  send: (input: string | Request, init?: Init) => Promise<Response>,
  allows: Allows,
) {
  return (input: string | URL | Request, init?: Init) => {
    const url = urlOf(input);
    if (!allows(url)) return Promise.reject(unreachable(url));
    return send(input instanceof URL ? input.href : input, init);
  };
}

/** Where a node `http.request` / `https.request` call is going. */
function requestTarget(first: unknown, protocol: string) {
  if (typeof first === 'string' || first instanceof URL) return String(first);
  const options = (first ?? {}) as {
    protocol?: string;
    hostname?: string;
    host?: string;
    port?: number | string;
  };
  const host = options.hostname ?? options.host ?? 'localhost';
  const port = options.port ? `:${options.port}` : '';
  return `${options.protocol ?? protocol}//${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}${port}/`;
}

/**
 * Node's `http` and `https` clients, refused outside `allows`: nothing in
 * main sends through them today, so nothing can start to unnoticed.
 */
export function guardNodeHttp(allows: Allows) {
  for (const [module, protocol] of [
    [http, 'http:'],
    [https, 'https:'],
  ] as const) {
    for (const name of ['request', 'get'] as const) {
      const send = module[name] as (...args: unknown[]) => unknown;
      Object.defineProperty(module, name, {
        configurable: true,
        writable: true,
        value: (...args: unknown[]) => {
          const target = requestTarget(args[0], protocol);
          if (!allows(target)) throw unreachable(target).cause;
          return send.apply(module, args);
        },
      });
    }
  }
}
