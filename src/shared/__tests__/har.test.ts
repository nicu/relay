import { describe, expect, it } from 'vitest';
import {
  keeps,
  noiseOf,
  recordingSummary,
  REDACTED,
  redactBody,
  redactUrl,
  toHar,
  type RecordedRequest,
  type Recording,
} from '../har';

const request = (change: Partial<RecordedRequest> = {}): RecordedRequest => ({
  id: '1',
  url: 'https://book.acme.test/api/rooms',
  method: 'GET',
  type: 'Fetch',
  requestHeaders: {},
  startedAt: 1_000,
  duration: 120,
  status: 200,
  mimeType: 'application/json',
  ...change,
});

const recording = (requests: RecordedRequest[]): Recording => ({
  url: 'https://book.acme.test/',
  title: 'Book',
  startedAt: 0,
  stoppedAt: 30_000,
  requests,
  console: [
    {
      level: 'error',
      text: 'Uncaught TypeError: x is undefined',
      at: 5,
      source: 'exception',
    },
    { level: 'warning', text: 'Deprecated', at: 6, source: 'console' },
    { level: 'log', text: 'hello', at: 7, source: 'console' },
  ],
});

describe('noise', () => {
  it('names what a request is', () => {
    expect(
      noiseOf(request({ url: 'https://www.google-analytics.com/g/collect' })),
    ).toContain('analytics');
    expect(
      noiseOf(request({ url: 'https://www.facebook.com/tr?id=1' })),
    ).toContain('analytics');
    expect(
      noiseOf(request({ type: 'Image', mimeType: 'image/png' })),
    ).toContain('images');
    expect(
      noiseOf(request({ url: 'https://cdn.test/a.woff2', type: 'Other' })),
    ).toContain('fonts');
    expect(noiseOf(request({ method: 'OPTIONS' }))).toContain('preflight');
    expect(noiseOf(request({ url: 'data:image/png;base64,AA' }))).toContain(
      'data',
    );
    expect(noiseOf(request())).toEqual([]);
  });

  it('keeps the app’s own calls, leaves out noise and what’s excluded', () => {
    expect(keeps(request())).toEqual({ kept: true });
    expect(keeps(request({ type: 'Image' }))).toEqual({
      kept: false,
      why: 'images',
    });
    // Asked for: kept.
    expect(keeps(request({ type: 'Image' }), { drop: [] })).toEqual({
      kept: true,
    });
    expect(
      keeps(request({ url: 'https://book.acme.test/health' }), {
        exclude: ['/health'],
      }),
    ).toEqual({ kept: false, why: 'excluded' });
    expect(
      keeps(request({ url: 'https://book.acme.test/v1/ping' }), {
        exclude: ['/\\/v1\\/(ping|beat)/'],
      }),
    ).toEqual({ kept: false, why: 'excluded' });
    expect(
      keeps(request({ url: 'https://other.test/x' }), { only: ['acme.test'] }),
    ).toEqual({ kept: false, why: 'other host' });
    expect(keeps(request(), { only: ['*.acme.test'] })).toEqual({ kept: true });
  });
});

describe('redaction', () => {
  it('hides secret query parameters and a URL’s own login', () => {
    expect(redactUrl('https://a.test/x?token=abc&page=2')).toBe(
      `https://a.test/x?token=${encodeURIComponent(REDACTED)}&page=2`,
    );
    expect(redactUrl('https://u:p@a.test/x')).toBe('https://a.test/x');
    expect(redactUrl('https://a.test/x?page=2')).toBe(
      'https://a.test/x?page=2',
    );
  });

  it('hides secret fields in JSON and form bodies, at any depth', () => {
    expect(
      JSON.parse(
        redactBody(
          JSON.stringify({
            email: 'a@b.c',
            password: 'pw',
            card: { cvv: '123', last4: '4242' },
          }),
          'application/json',
        )!,
      ),
    ).toEqual({
      email: 'a@b.c',
      password: REDACTED,
      card: { cvv: REDACTED, last4: '4242' },
    });
    expect(
      redactBody('user=sam&api_key=k1', 'application/x-www-form-urlencoded'),
    ).toBe(`user=sam&api_key=${encodeURIComponent(REDACTED)}`);
    expect(redactBody('{"guest":"Sam"}', 'application/json', ['guest'])).toBe(
      `{"guest":"${REDACTED}"}`,
    );
  });
});

describe('the HAR', () => {
  it('holds the kept requests in order, secrets redacted, and says what it left out', () => {
    const { har, dropped } = toHar(
      recording([
        request({
          id: '2',
          startedAt: 2_000,
          method: 'POST',
          url: 'https://book.acme.test/api/book?session=s1',
          requestHeaders: {
            Authorization: 'Bearer t',
            'Content-Type': 'application/json',
          },
          postData: '{"name":"Sam","token":"t"}',
          status: 500,
          responseHeaders: {
            'Set-Cookie': 'sid=1',
            'Content-Type': 'application/json',
          },
          body: '{"error":"boom"}',
          timing: {
            dnsStart: 1,
            dnsEnd: 3,
            connectStart: 3,
            connectEnd: 9,
            sslStart: 5,
            sslEnd: 9,
            sendStart: 10,
            sendEnd: 11,
            receiveHeadersEnd: 100,
          },
          duration: 120,
        }),
        request({ id: '1', startedAt: 1_000 }),
        request({ id: '3', type: 'Image', mimeType: 'image/png' }),
        request({
          id: '4',
          url: 'https://www.googletagmanager.com/gtm.js',
          type: 'Script',
        }),
      ]),
    );
    expect(dropped).toEqual({ images: 1, analytics: 1 });
    const { entries } = har.log;
    expect(har.log.version).toBe('1.2');
    expect(entries.map((e) => e.request.url)).toEqual([
      'https://book.acme.test/api/rooms',
      `https://book.acme.test/api/book?session=${encodeURIComponent(REDACTED)}`,
    ]);
    const book = entries[1];
    expect(book.request.headers).toContainEqual({
      name: 'Authorization',
      value: REDACTED,
    });
    expect(book.request.postData?.text).toBe(
      `{"name":"Sam","token":"${REDACTED}"}`,
    );
    expect(book.response.headers).toContainEqual({
      name: 'Set-Cookie',
      value: REDACTED,
    });
    expect(book.response.status).toBe(500);
    expect(book.response.content.text).toBe('{"error":"boom"}');
    expect(book.timings).toEqual({
      blocked: 1,
      dns: 2,
      connect: 6,
      ssl: 4,
      send: 1,
      wait: 89,
      receive: 20,
    });
  });

  it('keeps secrets when asked not to redact', () => {
    const { har } = toHar(
      recording([request({ requestHeaders: { Authorization: 'Bearer t' } })]),
      { redact: false },
    );
    expect(har.log.entries[0].request.headers).toEqual([
      { name: 'Authorization', value: 'Bearer t' },
    ]);
  });

  it('sums up what went wrong for an agent', () => {
    const rec = recording([
      request({
        id: '1',
        status: 404,
        url: 'https://book.acme.test/api/x?token=t',
        duration: 30,
      }),
      request({
        id: '2',
        error: 'net::ERR_CONNECTION_REFUSED',
        status: undefined,
        duration: 5,
      }),
      request({ id: '3', duration: 900 }),
    ]);
    const { kept, dropped } = toHar(rec);
    const summary = recordingSummary(rec, kept, dropped);
    expect(summary.requests).toBe(3);
    expect(summary.failed).toEqual([
      `GET https://book.acme.test/api/x?token=${encodeURIComponent(REDACTED)} → 404 (30ms)`,
      'GET https://book.acme.test/api/rooms → net::ERR_CONNECTION_REFUSED (5ms)',
    ]);
    expect(summary.slowest[0]).toBe(
      'GET https://book.acme.test/api/rooms → 200 (900ms)',
    );
    expect(summary.console).toEqual({
      errors: 1,
      warnings: 1,
      firstErrors: ['Uncaught TypeError: x is undefined'],
    });
  });

  it('sums up with secrets redacted even when the HAR keeps them', () => {
    const rec: Recording = {
      ...recording([
        request({
          status: 500,
          url: 'https://book.acme.test/api/x?access_token=t1',
        }),
      ]),
      console: [
        {
          level: 'error',
          text: 'Failed to load https://book.acme.test/a?api_key=k1 (500)',
          at: 5,
          source: 'network',
        },
      ],
    };
    const options = { redact: false };
    const { har, kept, dropped } = toHar(rec, options);
    expect(har.log.entries[0].request.url).toContain('access_token=t1');
    const summary = recordingSummary(rec, kept, dropped, options);
    const shown = JSON.stringify(summary);
    expect(shown).not.toContain('t1');
    expect(shown).not.toContain('k1');
    expect(summary.console.firstErrors[0]).toBe(
      `Failed to load https://book.acme.test/a?api_key=${encodeURIComponent(REDACTED)} (500)`,
    );
  });
});
