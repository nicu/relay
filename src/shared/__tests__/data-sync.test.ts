import { describe, expect, it } from 'vitest';
import { MockOutboxEntry } from '../../test/mocks/outbox.mock';
import { isRefused, type OutboxStatus } from '../data/outbox';
import { overallSync, syncingText } from '../data/sync';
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

describe('what’s syncing, in a few words', () => {
  it('counts each kind, the most first, the rest as more', () => {
    const epics = Array.from(
      { length: 40 },
      (_, i) => `list:epic:P-${i}` as const,
    );
    const projects = ['list:project:PAY', 'list:project:CARS'] as const;
    expect(syncingText([...epics, ...projects, 'inbox'])).toBe(
      '40 epics, 2 projects, Inbox',
    );
    expect(syncingText(['issue:P-1'])).toBe('1 issue');
    expect(
      syncingText([...epics, ...projects, 'inbox', 'issue:P-1', 'list:triage']),
    ).toBe('40 epics, 2 projects, Inbox, 2 more');
    expect(syncingText([])).toBe('');
  });
});
