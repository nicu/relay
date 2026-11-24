// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { serveRead } from '../serve';
import type { FromReadWorker } from '../protocol';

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
    const told: FromReadWorker[] = [];
    const answer = serveRead(
      queries,
      { id: 4, query: 'issueDetails', params: { key: 'NW-1' } },
      (m) => told.push(m),
    );
    expect(answer).toEqual({
      id: 4,
      ok: true,
      value: { data: { key: 'NW-1' }, syncedAt: 1 },
    });
    expect(told[0]).toEqual({ type: 'read', topic: 'issue:NW-1' });
    expect(told[1]).toMatchObject({ type: 'took', query: 'issueDetails' });
  });

  it('asks for no refresh with `sync: false`', () => {
    const told: FromReadWorker[] = [];
    serveRead(
      queries,
      { id: 1, query: 'people', params: {}, options: { sync: false } },
      (m) => told.push(m),
    );
    expect(told.map((m) => m.type)).toEqual(['took']);
  });

  it('refuses what main’s data:read would, and queries it doesn’t serve, telling main', () => {
    const tell = vi.fn();
    expect(
      serveRead(queries, { id: 2, query: 'inbox', params: {} }, tell),
    ).toEqual({ id: 2, ok: false, message: 'Unknown query: inbox' });
    expect(
      serveRead(queries, { id: 3, query: 'people', params: 'x' }, tell),
    ).toMatchObject({ id: 3, ok: false });
    // Neither reaches the topic or the load log; main records each.
    expect(tell.mock.calls.map(([m]) => m)).toEqual([
      { type: 'failed', query: 'inbox', message: 'Unknown query: inbox' },
      {
        type: 'failed',
        query: 'people',
        message: 'people: params must be an object.',
      },
    ]);
  });
});
