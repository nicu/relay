// Gmail's REST API (v1), read-only, over HTTPS to gmail.googleapis.com
// only. Every call is a GET: `gmail.readonly` allows nothing else anyway.
// A refused access token is refreshed once and the call tried again.
// Calls spend from a budget of Gmail's quota units per minute, well under
// its per-user limit; a rate limit anyway pauses every call for a minute
// (the read stops and the poll comes back after it). Google's 5xx wait and
// try again a few times. No token is ever logged.

import type { DevLog } from '../../core/dev-log';
import type { TokenSession } from '../../oauth/token-session';

const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const REQUEST_TIMEOUT_MS = 30_000;
/** Tries per call for Google's own failures (5xx). */
const ATTEMPTS = 4;
/**
 * Quota units spent in any minute: Gmail allows a user 15,000; this leaves
 * room for the window's edges and anything else signed in as them.
 */
export const UNITS_PER_MINUTE = 6_000;
const MINUTE_MS = 60_000;
/** Least time between two calls starting, so a burst spreads out. */
const MIN_GAP_MS = 30;
/** After a rate limit, every call waits this long (the quota is per minute). */
export const RATE_PAUSE_MS = 60_000;
/** Each call's cost in quota units, as Gmail counts them. */
const COST = { profile: 1, labels: 1, list: 5, message: 5, history: 2 };
/** First wait when Google doesn't say; doubles each try. */
const BACKOFF_MS = 1_000;
/** Longest wait inside one call; longer ones go back to the poll's pause. */
const MAX_WAIT_MS = 30_000;

const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

/** A failed call: its status, Google's reason, how long Google asks to wait. */
export class GmailError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly reason?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'GmailError';
  }

  get rateLimited() {
    return (
      this.status === 429 || (!!this.reason && RATE_REASONS.has(this.reason))
    );
  }
}

export interface GmailProfile {
  emailAddress: string;
  historyId: string;
}

export interface GmailLabel {
  id: string;
  name: string;
  type?: 'system' | 'user';
}

export interface GmailMessageRef {
  id: string;
  threadId: string;
}

export interface GmailHeader {
  name: string;
  value: string;
}

/** A message part as `format=full` and `format=metadata` give it. */
export interface GmailPart {
  partId?: string;
  mimeType?: string;
  filename?: string;
  headers?: GmailHeader[];
  body?: { size?: number; data?: string; attachmentId?: string };
  parts?: GmailPart[];
}

export interface GmailMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  historyId?: string;
  /** Epoch ms, as text. */
  internalDate?: string;
  sizeEstimate?: number;
  payload?: GmailPart;
  /** `format=raw`: the whole message, base64url. */
  raw?: string;
}

/** A message as a history record names it. */
export interface GmailHistoryMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
}

export interface GmailHistoryRecord {
  id: string;
  messagesAdded?: { message: GmailHistoryMessage }[];
  messagesDeleted?: { message: GmailHistoryMessage }[];
  labelsAdded?: { message: GmailHistoryMessage; labelIds?: string[] }[];
  labelsRemoved?: { message: GmailHistoryMessage; labelIds?: string[] }[];
}

export interface GmailHistoryPage {
  history?: GmailHistoryRecord[];
  nextPageToken?: string;
  /** The mailbox's current history id. */
  historyId: string;
}

export const METADATA_HEADERS = [
  'From',
  'To',
  'Cc',
  'Subject',
  'Date',
  'Message-ID',
  'In-Reply-To',
  'References',
];

export interface GmailApi {
  profile(): Promise<GmailProfile>;
  labels(): Promise<GmailLabel[]>;
  /** One page of a label's messages, newest first (`q` such as `after:1700000000`). */
  listMessages(options: {
    labelId: string;
    q?: string;
    pageToken?: string;
  }): Promise<{ messages?: GmailMessageRef[]; nextPageToken?: string }>;
  message(
    id: string,
    format: 'metadata' | 'raw' | 'full' | 'minimal',
  ): Promise<GmailMessage>;
  /** One page of changes since `startHistoryId`; a 404 when it's too old. */
  history(options: {
    startHistoryId: string;
    pageToken?: string;
  }): Promise<GmailHistoryPage>;
}

type Fetch = typeof fetch;

const sleepFor = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `Retry-After` in ms (seconds or an HTTP date); undefined when absent. */
function retryAfter(response: Response): number | undefined {
  const value = response.headers.get('retry-after');
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

interface ErrorBody {
  error?: {
    code?: number;
    message?: string;
    errors?: { reason?: string }[];
    status?: string;
  };
}

export function createGmailApi(options: {
  session: TokenSession;
  fetch?: Fetch;
  /** Waits between tries; tests make it instant. */
  sleep?: (ms: number) => Promise<void>;
  /** The Logs page (development builds): each call, never its token. */
  log?: DevLog;
}): GmailApi {
  const fetchImpl = options.fetch ?? fetch;
  const sleep = options.sleep ?? sleepFor;
  const log = options.log;
  // What was spent, when: the last minute's sum is the budget's use.
  let spent: { at: number; units: number }[] = [];
  let nextStart = 0;
  let pausedUntil = 0;
  const spentInMinute = (now: number) => {
    spent = spent.filter((s) => s.at > now - MINUTE_MS);
    return spent.reduce((sum, s) => sum + s.units, 0);
  };
  /** When enough of the minute's spending has aged out for `units` more. */
  const budgetFreeAt = (used: number, units: number) => {
    let left = used;
    for (const s of spent) {
      left -= s.units;
      if (left + units <= UNITS_PER_MINUTE) return s.at + MINUTE_MS;
    }
    return Date.now();
  };
  const paused = (now: number) =>
    new GmailError(
      'Gmail’s per-minute limit was reached.',
      429,
      'rateLimitExceeded',
      pausedUntil - now,
    );

  /**
   * Waits for a turn: past a rate limit's pause (else fails at once, so a
   * read stops and its poll comes back), within the minute's budget, and
   * MIN_GAP_MS after the call before. Calls run in turn, however many wait.
   */
  async function spend(units: number) {
    for (;;) {
      const now = Date.now();
      if (now < pausedUntil) throw paused(now);
      const used = spentInMinute(now);
      const at = Math.max(now, nextStart);
      const freeAt =
        used + units <= UNITS_PER_MINUTE ? at : budgetFreeAt(used, units);
      if (freeAt <= now) {
        nextStart = now + MIN_GAP_MS;
        spent.push({ at: now, units });
        return;
      }
      if (freeAt - now > 1_000)
        log?.debug('mail.gmail', 'Waiting for the budget', {
          ms: freeAt - now,
          spentLastMinute: used,
          budget: UNITS_PER_MINUTE,
        });
      await sleep(freeAt - now);
    }
  }

  async function get<T>(
    path: string,
    units: number,
    query: [string, string][] = [],
  ): Promise<T> {
    const url = new URL(`${API}${path}`);
    for (const [name, value] of query) url.searchParams.append(name, value);
    let refreshed = false;
    for (let attempt = 1; ; attempt++) {
      const token = await options.session.accessToken();
      await spend(units);
      const started = Date.now();
      let response: Response;
      try {
        response = await fetchImpl(url, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (cause) {
        log?.warn('mail.gmail', `GET ${path} unreachable`, { cause });
        throw new GmailError('Can’t reach Gmail. Check your connection.', 0);
      }
      if (response.ok) {
        log?.debug('mail.gmail', `GET ${path} ${response.status}`, {
          ms: Date.now() - started,
          units,
          spentLastMinute: spentInMinute(Date.now()),
          query: Object.fromEntries(query),
        });
        return (await response.json()) as T;
      }
      const body = (await response.json().catch(() => ({}))) as ErrorBody;
      const reason = body.error?.errors?.[0]?.reason;
      const wait = retryAfter(response);
      const error = new GmailError(
        body.error?.message?.slice(0, 200) ??
          `Gmail answered ${response.status}.`,
        response.status,
        reason,
        wait,
      );
      log?.warn('mail.gmail', `GET ${path} ${response.status}`, {
        attempt,
        reason,
        retryAfterMs: wait,
        message: error.message,
      });
      // A token Google no longer takes: refresh once (a refused refresh
      // throws GoogleSignInExpired from the session).
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        options.session.invalidate();
        continue;
      }
      // Over the quota anyway: every call waits out the minute.
      if (error.rateLimited) {
        const now = Date.now();
        pausedUntil = now + Math.max(wait ?? 0, RATE_PAUSE_MS);
        log?.warn('mail.gmail', 'Paused for Gmail’s rate limit', {
          ms: pausedUntil - now,
          spentLastMinute: spentInMinute(now),
        });
        throw paused(now);
      }
      const retryable =
        response.status === 500 ||
        response.status === 502 ||
        response.status === 503 ||
        response.status === 504;
      if (!retryable || attempt >= ATTEMPTS) throw error;
      const delay =
        wait ?? BACKOFF_MS * 2 ** (attempt - 1) + Math.random() * 250;
      if (delay > MAX_WAIT_MS) throw error;
      await sleep(delay);
    }
  }

  return {
    profile: () => get<GmailProfile>('/profile', COST.profile),
    labels: async () =>
      (await get<{ labels?: GmailLabel[] }>('/labels', COST.labels)).labels ??
      [],
    listMessages: ({ labelId, q, pageToken }) =>
      get('/messages', COST.list, [
        ['labelIds', labelId],
        ['maxResults', '500'],
        ...(q ? ([['q', q]] as [string, string][]) : []),
        ...(pageToken
          ? ([['pageToken', pageToken]] as [string, string][])
          : []),
      ]),
    message: (id, format) =>
      get(`/messages/${encodeURIComponent(id)}`, COST.message, [
        ['format', format],
        ...(format === 'metadata'
          ? METADATA_HEADERS.map((h): [string, string] => [
              'metadataHeaders',
              h,
            ])
          : []),
      ]),
    history: ({ startHistoryId, pageToken }) =>
      get('/history', COST.history, [
        ['startHistoryId', startHistoryId],
        ['maxResults', '500'],
        ['historyTypes', 'messageAdded'],
        ['historyTypes', 'messageDeleted'],
        ['historyTypes', 'labelAdded'],
        ['historyTypes', 'labelRemoved'],
        ...(pageToken
          ? ([['pageToken', pageToken]] as [string, string][])
          : []),
      ]),
  };
}
