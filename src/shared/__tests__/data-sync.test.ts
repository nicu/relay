import { describe, expect, it } from 'vitest';
import { MockOutboxEntry } from '../../test/mocks/outbox.mock';
import { isRefused, type OutboxStatus } from '../data/outbox';
import { overallSync } from '../data/sync';
import { parseTopic, topics } from '../data/topics';

const outbox = (
  states: OutboxStatus['entries'][number]['state'][],
  paused = false,
): OutboxStatus => ({
  entries: states.map((state) => MockOutboxEntry({ state })),
  paused,
});

describe('isRefused', () => {
  it('is a change Jira won’t take, or one that conflicts', () => {
    expect(isRefused({ state: 'failed' })).toBe(true);
    expect(isRefused({ state: 'conflict' })).toBe(true);
    expect(isRefused({ state: 'queued' })).toBe(false);
    expect(isRefused({ state: 'pushing' })).toBe(false);
  });
});

describe('parseTopic', () => {
  it('reads back what `topics` builds', () => {
    expect(parseTopic(topics.issue('ONE-2'))).toEqual({
      kind: 'issue',
      key: 'ONE-2',
    });
    expect(parseTopic(topics.list('epic:ONE-5'))).toEqual({
      kind: 'epic',
      key: 'ONE-5',
    });
    expect(parseTopic(topics.list('assigned'))).toEqual({
      kind: 'list',
      view: 'assigned',
    });
    expect(parseTopic(topics.worklogs('2026-10-05'))).toEqual({
      kind: 'worklogs',
      week: '2026-10-05',
    });
    expect(parseTopic(topics.inbox())).toEqual({ kind: 'inbox' });
  });
});

describe('overallSync', () => {
  it('puts refused changes first, saying when one conflicts', () => {
    expect(
      overallSync('syncing', true, outbox(['queued', 'conflict']), 2),
    ).toEqual({ state: 'refused', refused: 1, conflict: true });
  });

  it('then a long fetch, then offline with what waits', () => {
    expect(overallSync('offline', true, outbox([]), 0).state).toBe('fetching');
    expect(overallSync('offline', false, outbox(['queued']), 0)).toEqual({
      state: 'offline',
      waiting: 1,
      signedOut: false,
    });
    expect(overallSync('idle', false, outbox([], true), 0)).toMatchObject({
      state: 'offline',
      signedOut: true,
    });
  });

  it('then sending, then failed reads, else synced', () => {
    expect(overallSync('idle', false, outbox(['queued']), 0)).toEqual({
      state: 'sending',
      waiting: 1,
    });
    expect(overallSync('syncing', false, outbox([]), 0).state).toBe('sending');
    expect(overallSync('error', false, outbox([]), 3)).toEqual({
      state: 'failed',
      failures: 3,
    });
    expect(overallSync('idle', false, outbox([]), 0)).toEqual({
      state: 'synced',
    });
  });
});
