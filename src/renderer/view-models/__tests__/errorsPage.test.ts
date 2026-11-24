import { describe, expect, it } from 'vitest';
import type { ErrorEntry } from '../../../shared/errors';
import { errorActions } from '../../../shared/errors';
import { errorRowView } from '../errorsPage';

const entry = (over: Partial<ErrorEntry> = {}): ErrorEntry => ({
  id: 1,
  at: 0,
  lastAt: 0,
  count: 1,
  source: 'outbox',
  key: 'NW-1',
  command: 'issue.create',
  message: 'No.',
  details: { opId: 4 },
  resolution: null,
  resolvedAt: null,
  seen: true,
  ...over,
});

describe('an error’s row and actions', () => {
  it('is red while failing, faint once resolved, and counts repeats', () => {
    expect(errorRowView(entry(), 60_000, '24h')).toMatchObject({
      tone: 'bad',
      icon: 'refused',
      source: 'Jira refusal',
      age: '1m',
      resolved: false,
    });
    expect(
      errorRowView(
        entry({ resolution: 'succeeded', count: 3, source: 'sync' }),
        0,
        '24h',
      ),
    ).toMatchObject({ tone: 'faint', source: 'Sync ×3', resolved: true });
  });

  it('offers Retry and Discard only while the change still waits', () => {
    expect(errorActions(entry())).toEqual({
      issue: 'NW-1',
      opId: 4,
      plugin: null,
    });
    expect(errorActions(entry({ resolution: 'discarded' })).opId).toBeNull();
  });

  it('offers Restart for a plugin', () => {
    expect(
      errorActions(
        entry({
          source: 'plugin',
          key: null,
          details: { plugin: 'worklogs-csv' },
        }),
      ),
    ).toEqual({ issue: null, opId: null, plugin: 'worklogs-csv' });
  });
});
