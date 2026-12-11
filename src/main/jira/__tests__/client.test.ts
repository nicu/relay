// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { Client } from 'jira.js/core';
import { withAnswerTimeout, withoutBulkChecks } from '../client';

vi.mock('electron', () => {
  throw new Error('The Jira module must not import electron.');
});

const schema = { safeParse: vi.fn() };

function sent(url: string) {
  const core = { sendRequest: vi.fn(async (request: unknown) => request) };
  const client = withoutBulkChecks(core as unknown as Client);
  void client.sendRequest({ url, method: 'GET', schema } as never);
  return core.sendRequest.mock.calls[0][0] as { schema?: unknown };
}

describe('the bulk issue reads', () => {
  it('skip the schema check: search pages, bulkfetch, comments', () => {
    for (const url of [
      '/rest/api/3/search/jql',
      '/rest/api/3/issue/bulkfetch',
      '/rest/api/3/issue/NW-1/comment',
    ]) {
      expect(sent(url).schema, url).toBeUndefined();
    }
  });

  it('keep it everywhere else', () => {
    for (const url of [
      '/rest/api/3/issue/NW-1',
      '/rest/api/3/issue/NW-1/comment/100',
      '/rest/api/3/issue/NW-1/transitions',
      '/rest/api/3/myself',
      '/rest/api/3/issue/10042/changelog',
    ]) {
      expect(sent(url).schema, url).toBe(schema);
    }
  });
});

describe('a request Jira doesn’t answer', () => {
  /** A send that answers only when its signal gives up. */
  const stalled = vi.fn(
    (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) =>
        init.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason),
        ),
      ),
  );
  const timeouts = { answer: 20, upload: 1_000 };

  it('gives up when the answer hasn’t begun in time', async () => {
    vi.useFakeTimers();
    try {
      const send = withAnswerTimeout(stalled, timeouts);
      const sending = send('https://x.atlassian.net/rest/api/3/myself', {
        method: 'GET',
      });
      const outcome = expect(sending).rejects.toMatchObject({
        name: 'TimeoutError',
      });
      await vi.advanceTimersByTimeAsync(timeouts.answer);
      await outcome;
    } finally {
      vi.useRealTimers();
    }
  });

  it('still stops when its caller cancels it', async () => {
    const send = withAnswerTimeout(stalled, timeouts);
    const caller = new AbortController();
    const sending = send('https://x.atlassian.net/rest/api/3/myself', {
      signal: caller.signal,
    });
    caller.abort(new Error('Cancelled'));
    await expect(sending).rejects.toThrow('Cancelled');
  });

  it('keeps no timer once Jira answers', async () => {
    vi.useFakeTimers();
    try {
      const send = withAnswerTimeout(async () => new Response('{}'), timeouts);
      await send('https://x.atlassian.net/rest/api/3/myself', {});
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
