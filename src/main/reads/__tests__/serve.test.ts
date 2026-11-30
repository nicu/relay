// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { serveRead } from '../serve';
import type { TellMain } from '../protocol';

/** What the worker told main, as [event, payload]. */
function telling() {
  const told: [string, unknown][] = [];
  const tell: TellMain = (name, payload) => void told.push([name, payload]);
  return { told, tell };
}

vi.mock('electron', () => {
  throw new Error('The read worker must not import electron.');
});

const queries = {
  people: vi.fn(() => ({ data: [{ id: 'ana', name: 'Ana' }], syncedAt: null })),
  issueDetails: vi.fn((params: { key: string }) => ({
    data: { key: params.key },
    syncedAt: 1,
  })),
} as never;

describe('a window’s read in the worker', () => {
  it('answers, and tells main the topic read and the time', () => {
    const { told, tell } = telling();
    const answer = serveRead(
      queries,
      { id: 4, query: 'issueDetails', params: { key: 'NW-1' } },
      tell,
    );
    expect(answer).toEqual({
      id: 4,
      ok: true,
      value: { data: { key: 'NW-1' }, syncedAt: 1 },
    });
    expect(told[0]).toEqual(['read', { topic: 'issue:NW-1' }]);
    expect(told[1]).toMatchObject(['took', { query: 'issueDetails' }]);
  });

  it('asks for no refresh with `sync: false`', () => {
    const { told, tell } = telling();
    serveRead(
      queries,
      { id: 1, query: 'people', params: {}, options: { sync: false } },
      tell,
    );
    expect(told.map(([name]) => name)).toEqual(['took']);
  });

  it('refuses what main’s data:read would, and queries it doesn’t serve, telling main', () => {
    const { told, tell } = telling();
    expect(
      serveRead(queries, { id: 2, query: 'inbox', params: {} }, tell),
    ).toEqual({ id: 2, ok: false, message: 'Unknown query: inbox' });
    expect(
      serveRead(queries, { id: 3, query: 'people', params: 'x' }, tell),
    ).toMatchObject({ id: 3, ok: false });
    // Neither reaches the topic or the load log; main records each.
    expect(told).toEqual([
      ['failed', { query: 'inbox', message: 'Unknown query: inbox' }],
      [
        'failed',
        { query: 'people', message: 'people: params must be an object.' },
      ],
    ]);
  });
});
