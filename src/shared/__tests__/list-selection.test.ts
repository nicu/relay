import { describe, expect, it } from 'vitest';
import {
  activatedKeys,
  findByTyping,
  rowInDirection,
  selectableBetween,
  selectionAfterMove,
  type SelectionMove,
} from '../list-selection';

const keys = ['a', 'b', 'header', 'c', 'd'];
const isSelectable = (index: number) => keys[index] !== 'header';

const move = (overrides: Partial<SelectionMove>): SelectionMove => ({
  index: 0,
  mode: 'select',
  keys,
  isSelectable,
  selection: new Set(),
  multiple: true,
  anchor: null,
  focusedIndex: -1,
  ...overrides,
});

describe('selectionAfterMove', () => {
  it('selects only the row it lands on, and anchors there', () => {
    expect(
      selectionAfterMove(move({ index: 1, selection: new Set(['a']) })),
    ).toEqual({ selection: new Set(['b']), anchor: 'b' });
  });

  it('leaves the selection alone on a move, or on a header', () => {
    expect(selectionAfterMove(move({ mode: 'move' }))).toBeNull();
    expect(selectionAfterMove(move({ index: 2 }))).toBeNull();
  });

  it('toggles a row in and out', () => {
    const selection = new Set(['a']);
    expect(
      selectionAfterMove(move({ index: 1, mode: 'toggle', selection }))
        ?.selection,
    ).toEqual(new Set(['a', 'b']));
    expect(
      selectionAfterMove(move({ index: 0, mode: 'toggle', selection }))
        ?.selection,
    ).toEqual(new Set());
  });

  it('extends from the anchor, skipping headers, and replaces', () => {
    expect(
      selectionAfterMove(
        move({
          index: 3,
          mode: 'extend',
          anchor: 'a',
          selection: new Set(['d']),
        }),
      ),
    ).toEqual({ selection: new Set(['a', 'b', 'c']), anchor: 'a' });
  });

  it('adds the range with extendAdd', () => {
    expect(
      selectionAfterMove(
        move({
          index: 1,
          mode: 'extendAdd',
          anchor: 'a',
          selection: new Set(['d']),
        }),
      )?.selection,
    ).toEqual(new Set(['d', 'a', 'b']));
  });

  it('falls back to the focus when the anchor has gone', () => {
    expect(
      selectionAfterMove(
        move({ index: 4, mode: 'extend', anchor: 'gone', focusedIndex: 3 }),
      ),
    ).toEqual({ selection: new Set(['c', 'd']), anchor: 'c' });
  });

  it('selects one row in a single-choice list, whatever the mode', () => {
    expect(
      selectionAfterMove(move({ index: 1, mode: 'toggle', multiple: false }))
        ?.selection,
    ).toEqual(new Set(['b']));
  });
});

describe('selectableBetween', () => {
  it('works either way round', () => {
    expect(selectableBetween(keys, isSelectable, 3, 1)).toEqual(['b', 'c']);
  });
});

describe('rowInDirection', () => {
  it('steps over headers when asked', () => {
    expect(rowInDirection(1, 1, 4, true, isSelectable)).toBe(3);
    expect(rowInDirection(1, 1, 4, false, isSelectable)).toBe(2);
  });

  it('stays at the ends', () => {
    expect(rowInDirection(4, 1, 4, true, isSelectable)).toBe(4);
    expect(rowInDirection(0, -1, 4, true, isSelectable)).toBe(0);
  });
});

describe('activatedKeys', () => {
  it('acts on the whole selection a row is in, in list order', () => {
    expect(
      activatedKeys(keys, 3, new Set(['d', 'c', 'gone']), isSelectable),
    ).toEqual(['c', 'd']);
  });

  it('acts on the row alone outside the selection', () => {
    expect(activatedKeys(keys, 1, new Set(['a']), isSelectable)).toEqual(['b']);
  });

  it('activates nothing on a header', () => {
    expect(activatedKeys(keys, 2, new Set(), isSelectable)).toEqual([]);
  });
});

describe('findByTyping', () => {
  const labels = ['Apple', 'Avocado', 'Banana', 'Blueberry'];
  const label = (index: number) => labels[index];
  const start = { text: '', at: 0 };

  it('finds a row by its first letter', () => {
    expect(findByTyping(start, 'b', 5000, 4, -1, label).index).toBe(2);
  });

  it('cycles through the rows starting with a repeated letter', () => {
    const first = findByTyping(start, 'b', 5000, 4, 2, label);
    expect(first.index).toBe(3);
    const second = findByTyping(first.typeahead, 'b', 5100, 4, 3, label);
    expect(second.index).toBe(2);
  });

  it('builds a word from letters typed close together', () => {
    const first = findByTyping(start, 'a', 5000, 4, -1, label);
    const second = findByTyping(first.typeahead, 'v', 5100, 4, 0, label);
    expect(second.index).toBe(1);
  });

  it('starts over after a pause', () => {
    const first = findByTyping(start, 'a', 5000, 4, -1, label);
    const second = findByTyping(first.typeahead, 'b', 7000, 4, 0, label);
    expect(second.typeahead.text).toBe('b');
    expect(second.index).toBe(2);
  });

  it('finds nothing for a letter no row starts with', () => {
    expect(findByTyping(start, 'z', 5000, 4, -1, label).index).toBe(-1);
  });
});
