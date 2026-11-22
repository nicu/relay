// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Topic } from '../../../shared/data/topics';
import { createTokenClient } from '../../jira/api-token';
import { issueHarness, fakeJira } from './issue-data-harness';

// A real client, Jira stubbed at `fetch`: the first request is rate limited.
const T = new Date(2026, 10, 22, 12).getTime();
const TOPIC = 'test:limited' as Topic;

function setup(headers: Record<string, string> = { 'retry-after': '60' }) {
  let answer = () =>
    new Response(JSON.stringify({ errorMessages: ['Rate limited.'] }), {
      status: 429,
      headers: { 'content-type': 'application/json', ...headers },
    });
  const fetch = vi.fn(async () => answer());
  vi.stubGlobal('fetch', fetch);
  const client = createTokenClient({
    siteUrl: 'https://demo.atlassian.net',
    email: 'me@example.com',
    apiToken: 'test-token',
  });
  const harness = issueHarness({ jira: { ...fakeJira(), client } });
  const read = () =>
    client.sendRequest({ url: '/rest/api/3/field' }) as Promise<unknown>;
  const recover = () => {
    answer = () =>
      new Response('[]', { headers: { 'content-type': 'application/json' } });
  };
  return { ...harness, sync: harness.data.sync, fetch, read, recover };
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sync once Jira rate limits', () => {
  it('sends nothing more until Retry-After is over, then reads again', async () => {
    const { sync, fetch, read, recover } = setup();
    sync.register(TOPIC, async () => void (await read()));
    for (let i = 0; i < 10; i++) await sync.read(TOPIC);
    expect(fetch).toHaveBeenCalledTimes(1);

    recover();
    vi.setSystemTime(T + 59_000);
    await sync.refresh(TOPIC, { force: true });
    expect(fetch).toHaveBeenCalledTimes(1);

    vi.setSystemTime(T + 80_000);
    await sync.refresh(TOPIC);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('stops whatever else reaches Jira through the client', async () => {
    const { fetch, read } = setup();
    for (let i = 0; i < 5; i++) await read().catch(() => undefined);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('is no failed read: not the wall of Sync failed', async () => {
    const { sync, read } = setup();
    sync.register(TOPIC, async () => void (await read()));
    await sync.refresh(TOPIC);
    expect(sync.failed()).toEqual([]);
  });

  it('never counts a read that swallowed it as synced', async () => {
    const { sync, statuses, read } = setup();
    sync.register(TOPIC, async () => void (await read().catch(() => null)));
    await sync.refresh(TOPIC);
    expect(statuses.at(-1)).toMatchObject({
      topic: TOPIC,
      state: 'idle',
      lastSyncedAt: null,
    });
  });
});
