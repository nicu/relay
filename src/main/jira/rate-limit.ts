// Jira's rate limit, kept by each client (docs/data-layer.md › Rate limits):
// once Jira answers 429, nothing more goes to it until Retry-After is over,
// longer each time it happens again. Every request of the client is held,
// so paging, menus, the outbox and reads that swallow their errors all wait.

import { markRateLimited } from './requests';

/** The shortest pause: a burst limit's Retry-After is one second. */
export const PAUSE_FIRST = 30_000;
/** The longest one of its own; a longer Retry-After is still honoured. */
export const PAUSE_MAX = 15 * 60_000;
/** Limited again this soon after a pause ended: the next one is longer. */
export const PAUSE_REPEATS_WITHIN = 10 * 60_000;

/** A limit on writes to one issue alone: the rest of Jira still answers. */
const ONE_ISSUE = 'jira-per-issue-on-write';

type Send = (url: string, init: RequestInit) => Promise<Response>;

const listeners = new Set<() => void>();

/** Called whenever some client's pause starts or grows. */
export function onRequestPause(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `Retry-After` (seconds, or a date) in ms; 0 without one. */
function retryAfter(headers: Headers, now: number) {
  const value = headers.get('retry-after');
  if (!value) return 0;
  const seconds = Number(value);
  const wait = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(value) - now;
  return Number.isFinite(wait) ? Math.max(0, wait) : 0;
}

/** A pause as it's kept over a restart (setting `jira.pause`). */
export interface KeptPause {
  until: number;
  repeats: number;
  /** When it was kept. */
  at: number;
}

export interface RequestPause {
  /** When requests go again (epoch ms); null: they go now. */
  until(): number | null;
  /** The pause under way, to keep. */
  kept(): KeptPause | null;
  /** Takes up a kept one: Jira said wait, whatever was restarted since. */
  restore(kept: KeptPause | undefined): void;
  /** `send`, held while paused and starting a pause on a 429. */
  guard(send: Send): Send;
}

export function createRequestPause({
  now = Date.now,
  random = Math.random,
}: { now?: () => number; random?: () => number } = {}): RequestPause {
  let until = 0;
  let repeats = 0;

  const pausedUntil = () => (until > now() ? until : null);

  const limited = (headers: Headers) => {
    const at = now();
    const asked = retryAfter(headers, at);
    if (until > at) {
      // The same burst's other answers: not a limit hit again.
      if (at + asked <= until) return;
      until = at + asked;
    } else {
      if (at - until > PAUSE_REPEATS_WITHIN) repeats = 0;
      const backoff = Math.min(PAUSE_MAX, PAUSE_FIRST * 2 ** repeats);
      repeats++;
      // A little past it, so what waited doesn't all go in the same instant.
      until = at + Math.max(asked, backoff) + random() * backoff * 0.2;
    }
    console.warn(
      `[jira] rate limited (${headers.get('ratelimit-reason') ?? 'no reason given'}): paused for ${Math.ceil((until - at) / 1000)} s`,
    );
    for (const listener of listeners) listener();
  };

  const held = (end: number) =>
    new Response(
      JSON.stringify({
        errorMessages: [
          'Jira is rate limiting Relay: it waits, then goes again on its own.',
        ],
      }),
      {
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          'content-type': 'application/json',
          'retry-after': String(Math.ceil((end - now()) / 1000)),
        },
      },
    );

  return {
    until: pausedUntil,
    kept: () => (pausedUntil() ? { until, repeats, at: now() } : null),
    restore(kept) {
      // Kept in a future the clock went back from: it says nothing.
      if (!kept || kept.at > now() || kept.until <= until) return;
      until = kept.until;
      repeats = kept.repeats;
    },
    guard: (send) => async (url, init) => {
      // Only Jira's API: a token's refresh or a file's store has its own.
      if (!new URL(url).pathname.includes('/rest/')) return send(url, init);
      const end = pausedUntil();
      if (end) {
        markRateLimited();
        return held(end);
      }
      const response = await send(url, init);
      if (response.status === 429) {
        markRateLimited();
        if (response.headers.get('ratelimit-reason') !== ONE_ISSUE)
          limited(response.headers);
      }
      return response;
    },
  };
}
