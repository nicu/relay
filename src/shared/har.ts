// A browser tab's network and console, recorded (docs/plans/browser-bridge.md
// › Network and console): what the extension collects, and the HAR Relay
// makes of it, with the noise left out and secrets redacted. Pure, so the
// extension, main, MCP and a plugin decide the same way.

/** A request as the extension recorded it from Chrome's `Network` domain. */
export interface RecordedRequest {
  id: string;
  url: string;
  method: string;
  /** Chrome's resource type: Document, XHR, Fetch, Script, Image, Font… */
  type: string;
  requestHeaders: Record<string, string>;
  postData?: string;
  /** Epoch ms when it started. */
  startedAt: number;
  /** Ms from start to the last byte, or to failing; absent if unfinished. */
  duration?: number;
  status?: number;
  statusText?: string;
  responseHeaders?: Record<string, string>;
  mimeType?: string;
  protocol?: string;
  remoteAddress?: string;
  /** Chrome's ResourceTiming, ms from its `requestTime`. */
  timing?: Record<string, number>;
  /** Bytes on the wire. */
  size?: number;
  fromCache?: boolean;
  /** Why it failed (`net::ERR_…`), or that it was canceled. */
  error?: string;
  /** Where it was sent on to, when it was a redirect. */
  redirectedTo?: string;
  body?: string;
  bodyBase64?: boolean;
}

/** A console message, an uncaught exception, or one of Chrome's own. */
export interface ConsoleLine {
  level: 'debug' | 'log' | 'info' | 'warning' | 'error';
  text: string;
  /** Epoch ms. */
  at: number;
  /** `console`, `exception`, or Chrome's (`network`, `security`, …). */
  source: string;
  url?: string;
  line?: number;
  stack?: string;
}

/** What a recording holds when it stops. */
export interface Recording {
  /** The tab's URL when it started, and its title. */
  url: string;
  title?: string;
  startedAt: number;
  stoppedAt: number;
  requests: RecordedRequest[];
  console: ConsoleLine[];
  /** It ended before it was stopped (the tab closed, the debugger left). */
  ended?: string;
  /** Requests past the most a recording keeps. */
  overflow?: number;
}

/** The kinds of noise a HAR can leave out. */
export const NOISE = [
  'analytics',
  'images',
  'fonts',
  'media',
  'stylesheets',
  'scripts',
  'preflight',
  'data',
  'extensions',
] as const;
export type Noise = (typeof NOISE)[number];

/** Left out unless asked for: what's rarely the bug. */
export const DEFAULT_NOISE: readonly Noise[] = [
  'analytics',
  'images',
  'fonts',
  'media',
  'preflight',
  'data',
  'extensions',
];

/** Trackers, tag managers, session replay, error and ad beacons. */
const ANALYTICS_HOSTS = [
  'google-analytics.com',
  'analytics.google.com',
  'googletagmanager.com',
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'facebook.net',
  'facebook.com/tr',
  'connect.facebook.net',
  'segment.io',
  'segment.com',
  'mixpanel.com',
  'amplitude.com',
  'heap.io',
  'heapanalytics.com',
  'hotjar.com',
  'hotjar.io',
  'fullstory.com',
  'clarity.ms',
  'logrocket.io',
  'lr-ingest.com',
  'datadoghq.com',
  'browser-intake-datadoghq.com',
  'nr-data.net',
  'newrelic.com',
  'sentry.io',
  'bugsnag.com',
  'intercom.io',
  'intercomcdn.com',
  'hubspot.com',
  'hs-analytics.net',
  'linkedin.com/px',
  'ads.linkedin.com',
  'bat.bing.com',
  'tiktok.com/i18n/pixel',
  'snapchat.com',
  'pinterest.com/ct',
  'quantserve.com',
  'scorecardresearch.com',
  'optimizely.com',
  'launchdarkly.com',
  'posthog.com',
];

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

const isAnalytics = (url: string) => {
  const host = hostOf(url);
  const plain = url.replace(/^\w+:\/\//, '').toLowerCase();
  return ANALYTICS_HOSTS.some((known) =>
    known.includes('/')
      ? plain.startsWith(known) || plain.includes(`.${known}`)
      : host === known || host.endsWith(`.${known}`),
  );
};

/** Which kinds of noise a request is. */
export function noiseOf(request: RecordedRequest): Noise[] {
  const kinds: Noise[] = [];
  const mime = (request.mimeType ?? '').toLowerCase();
  const { type, url } = request;
  if (isAnalytics(url) || type === 'Ping' || type === 'CSPViolationReport')
    kinds.push('analytics');
  if (type === 'Image' || mime.startsWith('image/')) kinds.push('images');
  if (
    type === 'Font' ||
    mime.startsWith('font/') ||
    /\.(woff2?|ttf|otf)(\?|$)/i.test(url)
  )
    kinds.push('fonts');
  if (
    type === 'Media' ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/')
  )
    kinds.push('media');
  if (type === 'Stylesheet' || mime === 'text/css') kinds.push('stylesheets');
  if (type === 'Script' || mime.includes('javascript')) kinds.push('scripts');
  if (request.method === 'OPTIONS' || type === 'Preflight')
    kinds.push('preflight');
  if (/^(data|blob):/i.test(url)) kinds.push('data');
  if (/^(chrome-extension|moz-extension):/i.test(url)) kinds.push('extensions');
  return kinds;
}

/** What a HAR leaves out and how it hides secrets. */
export interface HarOptions {
  /** Kinds of noise left out; `DEFAULT_NOISE` when not given. */
  drop?: readonly Noise[];
  /**
   * URLs left out: a part of the URL (`/health`), or a regular expression
   * between slashes (`/\/v1\/(ping|beat)/`).
   */
  exclude?: string[];
  /** Only these hosts (and their subdomains), when given. */
  only?: string[];
  /** Secrets replaced by `[redacted]`; on unless false. */
  redact?: boolean;
  /** More names to redact in headers, query strings and bodies. */
  redactNames?: string[];
}

/** A pattern from `exclude`: a regular expression between slashes, or a part. */
function matcher(pattern: string): (url: string) => boolean {
  const regex = /^\/(.+)\/([a-z]*)$/.exec(pattern);
  if (regex) {
    try {
      const compiled = new RegExp(regex[1], regex[2]);
      return (url) => compiled.test(url);
    } catch {
      // Not a regular expression after all: a part of the URL.
    }
  }
  return (url) => url.includes(pattern);
}

/** Whether a request stays, and if not, why. */
export function keeps(
  request: RecordedRequest,
  options: HarOptions = {},
): { kept: true } | { kept: false; why: Noise | 'excluded' | 'other host' } {
  const drop = new Set(options.drop ?? DEFAULT_NOISE);
  const noise = noiseOf(request).find((kind) => drop.has(kind));
  if (noise) return { kept: false, why: noise };
  if (options.exclude?.some((pattern) => matcher(pattern)(request.url)))
    return { kept: false, why: 'excluded' };
  if (options.only?.length) {
    const host = hostOf(request.url);
    const wanted = options.only.map((h) =>
      h.toLowerCase().replace(/^\*\./, ''),
    );
    if (!wanted.some((h) => host === h || host.endsWith(`.${h}`)))
      return { kept: false, why: 'other host' };
  }
  return { kept: true };
}

// ── Redaction ───────────────────────────────────────────────────────────

export const REDACTED = '[redacted]';

/** Headers that carry credentials whatever their value. */
const SECRET_HEADERS = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-access-token',
  'x-csrf-token',
  'x-xsrf-token',
  'x-amz-security-token',
]);

/** A name that says its value is a secret (a header, a query parameter, a field). */
const SECRET_NAME =
  /(^|[-_.])(token|secret|password|passwd|pwd|session|sessionid|sid|apikey|api[-_]key|auth|authorization|credential|credentials|signature|sig|otp|pin|cvv|cvc|card[-_]?number|ssn)($|[-_.])/i;

const secretName = (name: string, extra: readonly string[]) =>
  SECRET_NAME.test(name) ||
  extra.some((n) => n.toLowerCase() === name.toLowerCase());

function redactHeaders(
  headers: Record<string, string> | undefined,
  extra: readonly string[],
) {
  if (!headers) return headers;
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      SECRET_HEADERS.has(name.toLowerCase()) || secretName(name, extra)
        ? REDACTED
        : value,
    ]),
  );
}

/** A URL with secret query parameters redacted. */
export function redactUrl(url: string, extra: readonly string[] = []) {
  try {
    const parsed = new URL(url);
    let changed = false;
    for (const name of Array.from(parsed.searchParams.keys())) {
      if (!secretName(name, extra)) continue;
      parsed.searchParams.set(name, REDACTED);
      changed = true;
    }
    // A URL's own user and password.
    if (parsed.username || parsed.password) {
      parsed.username = '';
      parsed.password = '';
      changed = true;
    }
    return changed ? parsed.toString() : url;
  } catch {
    return url;
  }
}

function redactJson(value: unknown, extra: readonly string[]): unknown {
  if (Array.isArray(value)) return value.map((item) => redactJson(item, extra));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([name, item]) => [
      name,
      secretName(name, extra) && item !== null && typeof item !== 'object'
        ? REDACTED
        : redactJson(item, extra),
    ]),
  );
}

/** A body (JSON or form) with its secret fields redacted. */
export function redactBody(
  body: string | undefined,
  mimeType: string | undefined,
  extra: readonly string[] = [],
) {
  if (!body) return body;
  const mime = (mimeType ?? '').toLowerCase();
  const trimmed = body.trimStart();
  if (
    mime.includes('json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[')
  ) {
    try {
      return JSON.stringify(redactJson(JSON.parse(body), extra));
    } catch {
      // Not JSON after all.
    }
  }
  if (
    mime.includes('x-www-form-urlencoded') ||
    /^[\w.%-]+=[^&]*(&[\w.%-]+=[^&]*)*$/.test(trimmed)
  ) {
    const params = new URLSearchParams(body);
    let changed = false;
    for (const name of Array.from(params.keys())) {
      if (!secretName(name, extra)) continue;
      params.set(name, REDACTED);
      changed = true;
    }
    return changed ? params.toString() : body;
  }
  return body;
}

// ── HAR 1.2 ──────────────────────────────────────────────────────────────

const pairs = (record: Record<string, string> | undefined) =>
  Object.entries(record ?? {}).map(([name, value]) => ({ name, value }));

const queryOf = (url: string) => {
  try {
    return [...new URL(url).searchParams].map(([name, value]) => ({
      name,
      value,
    }));
  } catch {
    return [];
  }
};

const header = (headers: Record<string, string> | undefined, name: string) =>
  Object.entries(headers ?? {}).find(
    ([key]) => key.toLowerCase() === name,
  )?.[1];

/** HAR's phases from Chrome's ResourceTiming (ms; -1 when not known). */
function timingsOf(request: RecordedRequest) {
  const t = request.timing;
  const total = request.duration ?? 0;
  if (!t)
    return {
      blocked: -1,
      dns: -1,
      connect: -1,
      ssl: -1,
      send: 0,
      wait: total,
      receive: 0,
    };
  const span = (from: string, to: string) =>
    t[from] >= 0 && t[to] >= 0 ? Math.max(0, t[to] - t[from]) : -1;
  const firstStart = [t.dnsStart, t.connectStart, t.sendStart].find(
    (value) => value !== undefined && value >= 0,
  );
  const headersAt = t.receiveHeadersEnd ?? 0;
  return {
    blocked: firstStart ?? -1,
    dns: span('dnsStart', 'dnsEnd'),
    connect: span('connectStart', 'connectEnd'),
    ssl: span('sslStart', 'sslEnd'),
    send: Math.max(0, span('sendStart', 'sendEnd')),
    wait: Math.max(0, headersAt - (t.sendEnd ?? 0)),
    receive: Math.max(0, total - headersAt),
  };
}

/** What a recording's HAR left out, by why. */
export type Dropped = Partial<
  Record<Noise | 'excluded' | 'other host', number>
>;

/**
 * The recording as HAR 1.2: its kept requests in order, secrets redacted
 * unless `redact` is false; and how many were left out, by why.
 */
export function toHar(
  recording: Recording,
  options: HarOptions = {},
  creator = { name: 'Relay', version: '1' },
) {
  const redact = options.redact !== false;
  const extra = options.redactNames ?? [];
  const dropped: Dropped = {};
  const kept: RecordedRequest[] = [];
  for (const request of recording.requests) {
    const verdict = keeps(request, options);
    if (verdict.kept) kept.push(request);
    else dropped[verdict.why] = (dropped[verdict.why] ?? 0) + 1;
  }
  const url = (value: string) => (redact ? redactUrl(value, extra) : value);
  const entries = kept
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((request) => {
      const requestHeaders = redact
        ? redactHeaders(request.requestHeaders, extra)
        : request.requestHeaders;
      const responseHeaders = redact
        ? redactHeaders(request.responseHeaders, extra)
        : request.responseHeaders;
      const requestType = header(request.requestHeaders, 'content-type');
      const postData =
        request.postData === undefined
          ? undefined
          : redact
            ? redactBody(request.postData, requestType, extra)
            : request.postData;
      const body =
        request.body === undefined || request.bodyBase64
          ? request.body
          : redact
            ? redactBody(request.body, request.mimeType, extra)
            : request.body;
      const httpVersion = (request.protocol ?? 'http/1.1').toUpperCase();
      return {
        pageref: 'page_1',
        startedDateTime: new Date(request.startedAt).toISOString(),
        time: Math.max(0, request.duration ?? 0),
        request: {
          method: request.method,
          url: url(request.url),
          httpVersion,
          headers: pairs(requestHeaders),
          queryString: queryOf(url(request.url)),
          cookies: [],
          headersSize: -1,
          bodySize: postData?.length ?? 0,
          ...(postData !== undefined
            ? {
                postData: {
                  mimeType: requestType ?? 'application/octet-stream',
                  text: postData,
                },
              }
            : {}),
        },
        response: {
          status: request.status ?? 0,
          statusText: request.statusText ?? '',
          httpVersion,
          headers: pairs(responseHeaders),
          cookies: [],
          content: {
            size: body?.length ?? request.size ?? 0,
            mimeType: request.mimeType ?? '',
            ...(body !== undefined
              ? {
                  text: body,
                  ...(request.bodyBase64 ? { encoding: 'base64' } : {}),
                }
              : {}),
          },
          redirectURL: request.redirectedTo ? url(request.redirectedTo) : '',
          headersSize: -1,
          bodySize: request.size ?? -1,
        },
        cache: {},
        timings: timingsOf(request),
        ...(request.remoteAddress
          ? {
              serverIPAddress: request.remoteAddress.replace(
                /^\[|\](:\d+)?$|:\d+$/g,
                '',
              ),
            }
          : {}),
        _resourceType: request.type.toLowerCase(),
        ...(request.error ? { _error: request.error } : {}),
        ...(request.fromCache ? { _fromCache: true } : {}),
      };
    });
  return {
    har: {
      log: {
        version: '1.2',
        creator,
        pages: [
          {
            startedDateTime: new Date(recording.startedAt).toISOString(),
            id: 'page_1',
            title: recording.title ?? url(recording.url),
            pageTimings: {},
          },
        ],
        entries,
      },
    },
    kept,
    dropped,
  };
}

/** The console with secrets in its URLs redacted. */
export function consoleOf(recording: Recording, options: HarOptions = {}) {
  if (options.redact === false) return recording.console;
  const extra = options.redactNames ?? [];
  return recording.console.map((line) => ({
    ...line,
    ...(line.url ? { url: redactUrl(line.url, extra) } : {}),
  }));
}

/** A request in a line: `POST /api/book → 500 (812ms)`. */
export function requestLine(request: RecordedRequest, redact = true) {
  const shown = redact ? redactUrl(request.url) : request.url;
  const outcome = request.error
    ? request.error
    : request.status !== undefined
      ? String(request.status)
      : 'no answer';
  const time =
    request.duration !== undefined
      ? ` (${Math.round(request.duration)}ms)`
      : '';
  return `${request.method} ${shown} → ${outcome}${time}`;
}

/**
 * What an agent needs from a recording to look into a bug, in short. Its
 * URLs are redacted even when the HAR keeps secrets (`redact: false`): it
 * is returned to the caller and kept with the capture.
 */
export function recordingSummary(
  recording: Recording,
  kept: RecordedRequest[],
  dropped: Dropped,
  options: HarOptions = {},
) {
  const extra = options.redactNames ?? [];
  const failed = kept.filter(
    (r) => r.error || (r.status !== undefined && r.status >= 400),
  );
  const slowest = [...kept]
    .filter((r) => r.duration !== undefined)
    .sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))
    .slice(0, 5);
  const lines = consoleOf(recording, options);
  const errors = lines.filter((line) => line.level === 'error');
  const warnings = lines.filter((line) => line.level === 'warning');
  return {
    seconds: Math.round((recording.stoppedAt - recording.startedAt) / 1000),
    requests: kept.length,
    dropped,
    failed: failed.slice(0, 20).map((r) => requestLine(r)),
    ...(failed.length > 20 ? { moreFailed: failed.length - 20 } : {}),
    slowest: slowest.map((r) => requestLine(r)),
    console: {
      errors: errors.length,
      warnings: warnings.length,
      firstErrors: errors.slice(0, 10).map((line) => {
        const text = line.text.replace(/\bhttps?:\/\/[^\s"'<>]+/g, (url) =>
          redactUrl(url, extra),
        );
        return text.length > 300 ? `${text.slice(0, 300)}…` : text;
      }),
    },
    ...(recording.ended ? { ended: recording.ended } : {}),
    ...(recording.overflow ? { overflow: recording.overflow } : {}),
  };
}
