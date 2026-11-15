// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { offMainQueries } from '../off-main-queries';

describe('reads off main’s thread', () => {
  it('asks product knowledge’s reader, the params as given', async () => {
    const asked: unknown[] = [];
    const queries = offMainQueries(
      async (read, params) => {
        asked.push([read, params]);
        return { data: { 'NW-1': [] }, syncedAt: null };
      },
      () => '2026-11-14',
    );
    expect(await queries.triageSuggestions({ keys: ['NW-1'] })).toEqual({
      data: { 'NW-1': [] },
      syncedAt: null,
    });
    expect(asked).toEqual([['triageSuggestions', { keys: ['NW-1'] }]]);
  });

  it('answers empty when the reader is stopped, as with nothing to show', async () => {
    const queries = offMainQueries(
      () => Promise.reject(new Error('Product knowledge stopped')),
      () => '2026-11-14',
    );
    expect((await queries.triageSuggestions({ keys: ['NW-1'] })).data).toEqual(
      {},
    );
    expect((await queries.handover(undefined)).data).toEqual({
      date: '2026-11-14',
      absence: null,
      waiting: [],
      onlyYou: [],
      people: [],
    });
  });
});
