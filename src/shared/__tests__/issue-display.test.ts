import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_DISPLAY,
  displayFor,
  ISSUE_GROUPINGS,
  normalizeDisplay,
  normalizeDisplayState,
} from '../issue-display';

describe('issue groupings', () => {
  it('has no Parent grouping; a view stored with one reads as Status', () => {
    expect(ISSUE_GROUPINGS.map((g) => g.value)).not.toContain('parent');
    expect(normalizeDisplay({ grouping: 'parent' }).grouping).toBe('status');
    expect(normalizeDisplay({ grouping: 'epic' }).grouping).toBe('epic');
  });
});

describe('view options', () => {
  it('are shared by every page of a kind, and built in until set', () => {
    const board = normalizeDisplay({ grouping: 'statusGroup' });
    const state = { views: { 'epic:*': board } };
    expect(displayFor(state, 'epic:ONE-9')).toEqual(board);
    expect(displayFor(state, 'my-work')).toEqual(BUILT_IN_DISPLAY);
  });

  it('move from per page to per kind, the last page winning, the old default gone', () => {
    const state = normalizeDisplayState({
      defaults: { grouping: 'epic' },
      views: {
        'epic:ONE-1': { grouping: 'status' },
        'epic:ONE-2': { grouping: 'statusGroup' },
        'project:PAY': { grouping: 'epic' },
        'project:*': { grouping: 'none' },
        'my-work': { grouping: 'next' },
      },
    });
    expect(Object.keys(state.views).sort()).toEqual([
      'epic:*',
      'my-work',
      'project:*',
    ]);
    expect(state.views['epic:*']?.grouping).toBe('statusGroup');
    expect(state.views['project:*']?.grouping).toBe('none');
    expect(state.views['my-work']?.grouping).toBe('next');
  });
});
