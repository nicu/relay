// A fake Jira Cloud the real app talks to over HTTP in end-to-end tests
// (docs/testing.md › Jira): REST v3 as jira.js sends it and the app's
// mappers read it (src/main/jira/), only the routes the app calls. It starts
// from the demo's seed, keeps every write, records every request, and
// answers 501 to anything it doesn't know, which fails the test.

import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { demoNow, runningFrom } from '../../src/main/demo/clock';
import { HttpError } from './errors';
import { Unsupported } from './jql';
import { routes, type Route } from './routes';
import { loadState, type ScreenField, type State, nextIssueKey } from './state';

/** A request the fake received, as the app sent it. */
export interface Received {
  method: string;
  path: string;
  /** Repeated parameters joined with commas, as Jira reads them. */
  query: Record<string, string>;
  /** The JSON body, or null. */
  body: unknown;
  /** Its headers, by lower-case name. */
  headers: Record<string, string>;
  /** What the fake answered (0 when it dropped the answer). */
  status: number;
}

/** Which requests a fault or a wait is for. */
export interface Match {
  method?: string;
  path: string | RegExp;
  /** Anything else the request must be (its body, its place). */
  where?: (request: Received) => boolean;
}

type Fault =
  | {
      kind: 'answer';
      status: number;
      body: unknown;
      headers?: Record<string, string>;
    }
  /** Does the work, then closes the connection: the answer is lost. */
  | { kind: 'drop' };

/** What the fake answers one request: nothing at all when it's dropped. */
interface Answer {
  status: number;
  headers: Record<string, string>;
  body?: string | Buffer | Uint8Array;
  drop?: true;
}

/**
 * Where an in-process fake is reached: a loopback port nothing listens on,
 * so the demo takes it as the machine's own (demo/network.ts) and a request
 * that slipped past the fake would fail rather than leave.
 */
export const IN_PROCESS_ORIGIN = 'http://127.0.0.1:1';

export const matches = (match: Match, request: Received) =>
  (!match.method || match.method === request.method) &&
  (typeof match.path === 'string'
    ? request.path === match.path
    : match.path.test(request.path)) &&
  (!match.where || match.where(request));

export class FakeJira {
  readonly requests: Received[] = [];
  /** Requests the fake has no route for (501): any fails the test. */
  readonly unknown: Received[] = [];
  private server = http.createServer(
    (request, response) => void this.handle(request, response),
  );
  private faults: { match: Match; fault: Fault }[] = [];
  private waiters: { match: Match; done: (request: Received) => void }[] = [];
  private loaded: State | null = null;
  origin = '';

  /** Jira's clock: what it stamps on writes and reads `now()` in JQL by. */
  private now: () => number = () => Date.now();

  /**
   * `folder`: the demo's, whose seed is the fake's first state. `now`: the
   * moment the app's main starts at (RELAY_DEMO_NOW, `2026-10-28T10:30`),
   * which Jira's clock then starts at too and runs on from at the real pace,
   * so what it stamps agrees with the app's; real time without one.
   */
  constructor(
    private readonly folder: string,
    { now }: { now?: string } = {},
  ) {
    const start = demoNow(now);
    if (now !== undefined && start === null)
      throw new Error(`Not a local date and time: ${now}`);
    if (start !== null) this.now = runningFrom(start);
  }

  async start() {
    await new Promise<void>((resolve) =>
      this.server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = this.server.address() as AddressInfo;
    this.origin = `http://127.0.0.1:${port}`;
    return this;
  }

  async stop() {
    this.server.closeAllConnections();
    await new Promise((resolve) => this.server.close(resolve));
  }

  /** What Jira holds: read from the seed on the first request. */
  get state(): State {
    this.loaded ??= { ...loadState(this.folder), now: this.now };
    return this.loaded;
  }

  /**
   * The key the next issue created in `project` gets (one past its highest),
   * so a test names it without knowing how many issues the demo holds.
   */
  nextKey(project: string): string {
    return nextIssueKey(this.state, project);
  }

  /** The next request matching answers `status` with Jira's error body. */
  failNext(match: Match, status: number, messages: string[], errors = {}) {
    this.faults.push({
      match,
      fault: {
        kind: 'answer',
        status,
        body: { errorMessages: messages, errors },
      },
    });
  }

  /** The next request matching is done, but its answer never arrives. */
  dropNext(match: Match) {
    this.faults.push({ match, fault: { kind: 'drop' } });
  }

  /** The next request matching is turned away: too many requests. */
  rateLimitNext(match: Match, retryAfterSeconds = 0) {
    this.faults.push({
      match,
      fault: {
        kind: 'answer',
        status: 429,
        body: { errorMessages: ['Rate limit exceeded.'], errors: {} },
        headers: { 'Retry-After': String(retryAfterSeconds) },
      },
    });
  }

  /**
   * A search brings at most this many of an issue's worklogs inline (Jira:
   * 20), with their total: past it, the app reads the rest another way.
   */
  inlineWorklogs(limit: number) {
    this.state.worklogsInline = limit;
  }

  /**
   * An issue's changelog brings at most its newest `limit` changes inline,
   * with their total: past it, the app reads the whole one in bulk.
   */
  inlineChangelog(limit: number) {
    this.state.changelogInline = limit;
  }

  /** Moves into this status ask for these fields on their screen. */
  screen(statusId: string, fields: Record<string, ScreenField>) {
    this.state.screens.set(statusId, fields);
  }

  /** The requests matching, in the order they came. */
  received(match: Match) {
    return this.requests.filter((request) => matches(match, request));
  }

  /** The `nth` request matching (1: the first), once it has come. */
  request(match: Match, nth = 1, timeout = 10_000): Promise<Received> {
    const found = this.received(match)[nth - 1];
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w.done !== done);
        reject(
          new Error(
            `Jira got no ${match.method ?? ''} ${match.path} (#${nth}) in ${timeout} ms; it got:\n${this.requests
              .map((r) => `${r.method} ${r.path} ${r.status}`)
              .join('\n')}`,
          ),
        );
      }, timeout);
      const done = (request: Received) => {
        if (this.received(match).length < nth) return;
        clearTimeout(timer);
        this.waiters = this.waiters.filter((w) => w.done !== done);
        resolve(request);
      };
      this.waiters.push({ match, done });
    });
  }

  /**
   * Answers the fake's requests in this process, with no socket: what a
   * test's app sends to `origin` goes here (src/test/app.ts). Not listening,
   * the origin is a loopback port nothing is on.
   */
  inProcess() {
    this.origin = IN_PROCESS_ORIGIN;
    return this;
  }

  /** `fetch`, answered by the fake: a dropped answer fails as a reset would. */
  async fetch(input: string | URL | Request, init?: RequestInit) {
    const request = new Request(input, init);
    const answer = await this.answer({
      method: request.method,
      url: request.url,
      headers: Object.fromEntries(request.headers),
      raw: Buffer.from(await request.arrayBuffer()),
    });
    if (answer.drop)
      throw new TypeError('fetch failed: the connection was reset');
    const { body } = answer;
    return new Response(
      answer.status === 204 || body === undefined
        ? null
        : typeof body === 'string'
          ? body
          : new Uint8Array(body),
      { status: answer.status, headers: answer.headers },
    );
  }

  private async handle(request: IncomingMessage, response: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const answer = await this.answer({
      method: request.method ?? 'GET',
      url: request.url ?? '/',
      headers: Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [
          name,
          String(value),
        ]),
      ),
      raw: Buffer.concat(chunks),
    });
    if (answer.drop) {
      response.socket?.destroy();
      return;
    }
    response.writeHead(answer.status, answer.headers).end(answer.body);
  }

  /** One request, whatever brought it: what the fake answers. */
  private async answer(request: {
    method: string;
    url: string;
    headers: Record<string, string>;
    raw: Buffer;
  }): Promise<Answer> {
    const url = new URL(request.url, this.origin);
    const { raw } = request;
    const type = request.headers['content-type'] ?? '';
    let body: unknown = null;
    if (raw.length && type.includes('json')) {
      try {
        body = JSON.parse(raw.toString('utf8'));
      } catch {
        body = raw.toString('utf8');
      }
    }
    const query: Record<string, string> = {};
    for (const name of new Set(url.searchParams.keys()))
      query[name] = url.searchParams.getAll(name).join(',');
    const received: Received = {
      method: request.method,
      path: url.pathname,
      query,
      body,
      headers: request.headers,
      status: 0,
    };
    this.requests.push(received);

    const send = (status: number, payload: unknown, headers = {}): Answer => {
      received.status = status;
      if (status === 204 || payload === undefined) return { status, headers };
      return {
        status,
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(payload),
      };
    };

    const faulty = this.faults.findIndex(({ match }) =>
      matches(match, received),
    );
    const fault = faulty >= 0 ? this.faults.splice(faulty, 1)[0].fault : null;
    try {
      if (fault?.kind === 'answer')
        return send(fault.status, fault.body, fault.headers);
      const found = this.route(received);
      if (!found) {
        this.unknown.push(received);
        return send(501, {
          errorMessages: [
            `The fake Jira has no route for ${received.method} ${received.path}.`,
          ],
          errors: {},
        });
      }
      const answer = await found.route.handle({
        state: this.state,
        origin: this.origin,
        params: found.params,
        query: url.searchParams,
        body,
        raw,
        contentType: type,
        headers: received.headers,
      });
      if (fault?.kind === 'drop') {
        received.status = 0;
        return { status: 0, headers: {}, drop: true };
      }
      if (answer.file) {
        received.status = 200;
        return {
          status: 200,
          headers: { 'Content-Type': answer.file.type },
          body: answer.file.content,
        };
      }
      return send(
        answer.status ?? (answer.body === undefined ? 204 : 200),
        answer.body,
      );
    } catch (error) {
      if (error instanceof Unsupported) {
        this.unknown.push(received);
        return send(501, { errorMessages: [error.message], errors: {} });
      }
      if (error instanceof HttpError) return send(error.status, error.body);
      return send(500, { errorMessages: [String(error)], errors: {} });
    } finally {
      // A copy: a waiter that is done leaves the list.
      for (const waiter of this.waiters.slice())
        if (matches(waiter.match, received)) waiter.done(received);
    }
  }

  private route(request: Received) {
    for (const route of routes as Route[]) {
      if (route.method !== request.method) continue;
      const found = route.path.exec(request.path);
      if (found)
        return { route, params: found.slice(1).map(decodeURIComponent) };
    }
    return null;
  }
}
