// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  createRequestPause,
  PAUSE_FIRST,
  PAUSE_MAX,
  PAUSE_REPEATS_WITHIN,
} from '../rate-limit';

const API = 'https://demo.atlassian.net/rest/api/3/field';

function setup() {
  let now = 1_000_000;
  let headers: Record<string, string> = {};
  const send = vi.fn(async () => new Response('{}', { status: 429, headers }));
  const pause = createRequestPause({ now: () => now, random: () => 0 });
  const request = pause.guard(send);
  return {
    pause,
    request,
    send,
    answer: (next: Record<string, string>) => void (headers = next),
    wait: () => (pause.until() ?? now) - now,
    pass: (ms: number) => void (now += ms),
  };
}

describe('the request pause', () => {
  it('waits longer each time it is limited again, then starts over', async () => {
    const { request, wait, pass, answer } = setup();
    answer({ 'retry-after': '1' });
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      await request(API, {});
      waits.push(wait());
      pass(wait() + 1);
    }
    expect(waits.slice(0, 3)).toEqual([
      PAUSE_FIRST,
      PAUSE_FIRST * 2,
      PAUSE_FIRST * 4,
    ]);
    expect(waits.at(-1)).toBe(PAUSE_MAX);

    pass(PAUSE_REPEATS_WITHIN + 1);
    await request(API, {});
    expect(wait()).toBe(PAUSE_FIRST);
  });

  it('honours a Retry-After longer than its own, as seconds or a date', async () => {
    const { request, wait, answer } = setup();
    answer({ 'retry-after': '3000' });
    await request(API, {});
    expect(wait()).toBe(3_000_000);

    const dated = setup();
    dated.answer({
      'retry-after': new Date(1_000_000 + 3_000_000).toUTCString(),
    });
    await dated.request(API, {});
    expect(dated.wait()).toBe(3_000_000);
  });

  it('counts one burst’s answers as one limit', async () => {
    const { request, wait, send } = setup();
    await Promise.all(Array.from({ length: 8 }, () => request(API, {})));
    expect(send).toHaveBeenCalledTimes(8);
    expect(wait()).toBe(PAUSE_FIRST);
  });

  it('doesn’t pause everything for a limit on writing one issue', async () => {
    const { request, pause, answer } = setup();
    answer({ 'ratelimit-reason': 'jira-per-issue-on-write' });
    await request(API, {});
    expect(pause.until()).toBeNull();
  });

  it('holds only Jira’s API', async () => {
    const { request, send } = setup();
    await request(API, {});
    await request(API, {});
    await request('https://auth.atlassian.com/oauth/token', {});
    expect(send).toHaveBeenCalledTimes(2);
  });
});
