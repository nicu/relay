import { describe, expect, it } from 'vitest';
import {
  errorFacts,
  errorReport,
  payloadSummary,
  redact,
  redactError,
  redactText,
  redactUrl,
  type ErrorEntry,
} from '../errors';

const TOKEN = 'ATATT3xFfGF0abcdefghijklmnop1234567890';

describe('redacting secrets from errors', () => {
  it('keeps a URL’s address and drops its query and fragment', () => {
    expect(
      redactText(
        'GET https://acme.atlassian.net/rest/api/3/search?jql=x&access_token=abc#top failed',
      ),
    ).toBe('GET https://acme.atlassian.net/rest/api/3/search?… failed');
  });

  it('drops tokens, auth headers and secret-named pairs', () => {
    const text = redactText(
      `Authorization: Bearer abc.def.ghi1234 token=${TOKEN} "apiKey": "sk-abcdefghijklmnopqrstuv" password=hunter2`,
    );
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain('abc.def.ghi1234');
    expect(text).not.toContain('sk-abcdefghijklmnopqrstuv');
    expect(text).not.toContain('hunter2');
  });

  it('drops a user and password in a link', () => {
    expect(redactUrl('https://me:secret@evil.example/path?q=1')).toBe(
      'https://evil.example/path',
    );
    expect(redactText('see https://me:secret@evil.example/x')).not.toContain(
      'secret',
    );
  });

  it('keeps an issue key, a commit sha and plain words', () => {
    const sha = 'a'.repeat(20) + '0123456789abcdef0123';
    expect(redactText(`NW-12 failed at ${sha}`)).toBe(`NW-12 failed at ${sha}`);
  });

  it('empties secret-named keys anywhere in a value', () => {
    expect(
      redact({ headers: { Authorization: 'Basic xyz', accept: 'json' }, n: 1 }),
    ).toEqual({
      headers: { Authorization: '[redacted]', accept: 'json' },
      n: 1,
    });
  });

  it('summarises a payload short, redacted', () => {
    const summary = payloadSummary({ summary: 'Fix', token: TOKEN });
    expect(summary).toContain('"summary":"Fix"');
    expect(summary).not.toContain(TOKEN);
    expect(payloadSummary(null)).toBeUndefined();
  });

  it('redacts every text of a new error', () => {
    const error = redactError({
      source: 'outbox',
      message: `refused with token=${TOKEN}`,
      details: { url: `https://x.test/?key=${TOKEN}` },
    });
    expect(JSON.stringify(error)).not.toContain(TOKEN);
  });
});

describe('reading an error', () => {
  const entry: ErrorEntry = {
    id: 7,
    at: Date.parse('2026-11-06T10:00:00Z'),
    lastAt: Date.parse('2026-11-06T10:05:00Z'),
    count: 2,
    source: 'outbox',
    key: 'APP-52',
    command: 'issue.create',
    message: 'Please select valid parent issue.',
    details: { label: 'New issue in APP', status: 400, attempts: 1 },
    resolution: 'succeeded',
    resolvedAt: null,
    seen: false,
  };

  it('lists its facts, ending with what happened next', () => {
    expect(errorFacts(entry)).toEqual([
      ['Source', 'Jira refusal'],
      ['Issue', 'APP-52'],
      ['About', 'issue.create'],
      ['Change', 'New issue in APP'],
      ['HTTP status', '400'],
      ['Attempts', '1'],
      ['Times', '2'],
      ['Then', 'Tried again and succeeded'],
    ]);
  });

  it('copies as a report', () => {
    const report = errorReport(entry);
    expect(report).toContain('Relay error #7');
    expect(report).toContain('Message: Please select valid parent issue.');
    expect(report).toContain('2 times');
  });
});
