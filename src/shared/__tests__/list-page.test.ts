import { describe, expect, it } from 'vitest';
import { changedIds, nextAfter, toggledId } from '../list-page';

const idOf = (item: string) => item;

describe('nextAfter', () => {
  it('moves to the next item', () => {
    expect(nextAfter(['a', 'b', 'c'], idOf, 'b')).toBe('c');
  });

  it('falls back to the one before at the end', () => {
    expect(nextAfter(['a', 'b', 'c'], idOf, 'c')).toBe('b');
  });

  it('has nothing left after the only item', () => {
    expect(nextAfter(['a'], idOf, 'a')).toBeUndefined();
  });
});

describe('changedIds', () => {
  it('ticks what would change something, not what is already here', () => {
    const entries = [
      { id: 'new', state: 'new' },
      { id: 'replaces', state: 'replaces' },
      { id: 'same', state: 'unchanged' },
    ];
    expect([...changedIds(entries, (e) => e.id)]).toEqual(['new', 'replaces']);
  });
});

describe('toggledId', () => {
  it('ticks and unticks without touching the set it was given', () => {
    const before = new Set(['a']);
    expect([...toggledId(before, 'b')]).toEqual(['a', 'b']);
    expect([...toggledId(before, 'a')]).toEqual([]);
    expect([...before]).toEqual(['a']);
  });
});
