import { describe, expect, it } from 'vitest';
import { MockInboxIssue, MockInboxItem } from '../../test/mocks/inbox.mock';
import {
  extendRun,
  inboxTargets,
  isShownItem,
  issueKeysOf,
  itemsOf,
  openAfterLeaving,
  rowTargets,
  snoozesOthers,
  snoozeTitle,
} from '../inbox-selection';

describe('inboxTargets', () => {
  it('acts on the ticked rows first', () => {
    expect(inboxTargets(['a', 'b'], 'c')).toEqual(['a', 'b']);
  });

  it('else on the open item', () => {
    expect(inboxTargets([], 'c')).toEqual(['c']);
  });

  it('has nothing to act on without either', () => {
    expect(inboxTargets([], null)).toEqual([]);
  });
});

describe('rowTargets', () => {
  it('takes all the ticks from a ticked row among several', () => {
    expect(rowTargets('a', new Set(['a', 'b']), ['a', 'b'])).toEqual({
      many: true,
      ids: ['a', 'b'],
    });
  });

  it('acts on just the row when it is not ticked', () => {
    expect(rowTargets('c', new Set(['a', 'b']), ['a', 'b'])).toEqual({
      many: false,
      ids: ['c'],
    });
  });

  it('acts on just the row when it is the only tick', () => {
    expect(rowTargets('a', new Set(['a']), ['a']).many).toBe(false);
  });
});

describe('openAfterLeaving', () => {
  const order = ['a', 'b', 'c', 'd'];

  it('keeps the open item when it stayed', () => {
    expect(openAfterLeaving(order, 'a', ['c'])).toBe('a');
  });

  it('opens the row that took its place', () => {
    expect(openAfterLeaving(order, 'b', ['b'])).toBe('c');
  });

  it('opens the one before when the last row left', () => {
    expect(openAfterLeaving(order, 'd', ['d'])).toBe('c');
  });

  it('skips everything that left together', () => {
    expect(openAfterLeaving(order, 'b', ['b', 'c'])).toBe('d');
  });

  it('opens nothing when the list is emptied', () => {
    expect(openAfterLeaving(order, 'a', order)).toBeNull();
  });

  it('starts at the top when what left was not shown', () => {
    expect(openAfterLeaving(order, null, ['z'])).toBe('a');
  });
});

describe('extendRun', () => {
  it('adds a run to what was already ticked', () => {
    expect([...extendRun(new Set(['x']), [], ['a', 'b'])]).toEqual([
      'x',
      'a',
      'b',
    ]);
  });

  it('unticks what the run covered as it reverses', () => {
    const shrunk = extendRun(new Set(['a', 'b', 'c']), ['a', 'b', 'c'], ['a']);
    expect([...shrunk]).toEqual(['a']);
  });
});

describe('issueKeysOf', () => {
  const issued = MockInboxItem({
    id: 'i',
    issue: MockInboxIssue({ key: 'PAY-1' }),
  });
  const check = MockInboxItem({ id: 'c' });

  it('skips items without an issue and ids that are gone', () => {
    expect(issueKeysOf([check, issued], ['c', 'gone', 'i'])).toEqual(['PAY-1']);
  });
});

describe('itemsOf', () => {
  it('follows the order asked for and skips the rest', () => {
    const a = MockInboxItem({ id: 'a' });
    const b = MockInboxItem({ id: 'b' });
    expect(itemsOf([a, b], ['b', null, 'a'])).toEqual([b, a]);
  });
});

describe('isShownItem', () => {
  const item = MockInboxItem({ id: 'a' });

  it('accepts having nothing open', () => {
    expect(isShownItem(null, [], [])).toBe(true);
  });

  it('finds it among the rows or the shown snoozed ones', () => {
    expect(isShownItem('a', [item], [])).toBe(true);
    expect(isShownItem('a', [], [item])).toBe(true);
  });

  it('says so when a filter hid it', () => {
    expect(isShownItem('a', [], [])).toBe(false);
  });
});

describe('snoozeTitle', () => {
  it('names one issue by its key', () => {
    expect(snoozeTitle(1, 'PAY-1')).toBe('Snooze PAY-1 until');
  });

  it('counts several', () => {
    expect(snoozeTitle(3, 'PAY-1')).toBe('Snooze 3 items until');
  });

  it('counts one without a key', () => {
    expect(snoozeTitle(1)).toBe('Snooze 1 item until');
  });
});

describe('snoozesOthers', () => {
  it('is about the item when nothing else is ticked', () => {
    expect(snoozesOthers(new Set(), 'a')).toBe(false);
    expect(snoozesOthers(new Set(['a']), 'a')).toBe(false);
  });

  it('is about the ticks otherwise', () => {
    expect(snoozesOthers(new Set(['b']), 'a')).toBe(true);
    expect(snoozesOthers(new Set(['a', 'b']), 'a')).toBe(true);
  });
});
