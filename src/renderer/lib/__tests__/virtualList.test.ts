import { describe, expect, it } from 'vitest';
import {
  arrivedRows,
  cursorOnFocus,
  rowEndingAfter,
  rowLayout,
  rowsBetween,
  scrollTopToReveal,
  selectionIsHere,
  sidewaysScrollBy,
  virtualRowId,
  type RevealRequest,
} from '../virtualList';

describe('rowLayout', () => {
  it('stacks rows with gaps between and padding around', () => {
    expect(
      rowLayout(3, () => 10, { gap: 2, paddingStart: 4, paddingEnd: 6 }),
    ).toEqual({ starts: [4, 16, 28], sizes: [10, 10, 10], totalSize: 44 });
  });

  it('is its padding when empty', () => {
    expect(rowLayout(0, () => 10, { paddingStart: 4, paddingEnd: 6 })).toEqual({
      starts: [],
      sizes: [],
      totalSize: 10,
    });
  });
});

describe('rowEndingAfter', () => {
  const layout = rowLayout(4, (index) => (index === 1 ? 50 : 10));

  it('finds the row holding an offset', () => {
    expect(rowEndingAfter(layout, 0)).toBe(0);
    expect(rowEndingAfter(layout, 30)).toBe(1);
    expect(rowEndingAfter(layout, 60)).toBe(2);
  });

  it('moves on at a row’s very end', () => {
    expect(rowEndingAfter(layout, 10)).toBe(1);
  });

  it('settles on the last row past the end', () => {
    expect(rowEndingAfter(layout, 1000)).toBe(3);
  });
});

describe('rowsBetween', () => {
  const layout = rowLayout(5, () => 10);
  const keys = ['a', 'b', 'c', 'd', 'e'];

  it('renders the rows touching the window', () => {
    expect(rowsBetween(layout, keys, 15, 30).map((row) => row.key)).toEqual([
      'b',
      'c',
    ]);
  });

  it('gives each row its place', () => {
    expect(rowsBetween(layout, keys, 0, 5)[0]).toEqual({
      index: 0,
      key: 'a',
      start: 0,
      size: 10,
    });
  });

  it('has nothing for no rows', () => {
    expect(
      rowsBetween(
        rowLayout(0, () => 10),
        [],
        0,
        100,
      ),
    ).toEqual([]);
  });
});

describe('scrollTopToReveal', () => {
  const request = (overrides: Partial<RevealRequest>): RevealRequest => ({
    top: 100,
    size: 20,
    inset: 0,
    scrollTop: 0,
    viewport: 200,
    leadPadding: 0,
    trailPadding: 0,
    align: 'nearest',
    ...overrides,
  });

  it('leaves a row in view alone', () => {
    expect(scrollTopToReveal(request({}))).toBeNull();
  });

  it('scrolls the least needed either way', () => {
    expect(scrollTopToReveal(request({ scrollTop: 150 }))).toBe(100);
    expect(scrollTopToReveal(request({ top: 300 }))).toBe(120);
  });

  it('stays clear of sticky rows', () => {
    expect(scrollTopToReveal(request({ scrollTop: 90, inset: 32 }))).toBe(68);
  });

  it('shows the first and last rows’ padding', () => {
    expect(
      scrollTopToReveal(request({ top: 8, scrollTop: 50, leadPadding: 8 })),
    ).toBe(0);
    expect(scrollTopToReveal(request({ top: 300, trailPadding: 12 }))).toBe(
      132,
    );
  });

  it('never scrolls above the top', () => {
    expect(
      scrollTopToReveal(request({ top: 5, scrollTop: 50, inset: 10 })),
    ).toBe(0);
  });

  describe('to the start', () => {
    it('leaves a row whose top shows, with half of it above the end', () => {
      expect(
        scrollTopToReveal(request({ align: 'start', top: 180 })),
      ).toBeNull();
    });

    it('brings a row barely showing to the top', () => {
      expect(scrollTopToReveal(request({ align: 'start', top: 195 }))).toBe(
        195,
      );
    });

    it('brings a row above the view to the top', () => {
      expect(
        scrollTopToReveal(
          request({ align: 'start', top: 50, scrollTop: 100, inset: 10 }),
        ),
      ).toBe(40);
    });
  });
});

describe('virtualRowId', () => {
  it('makes an id out of any key', () => {
    expect(virtualRowId('list', 'palette:a.b/c')).toBe('list-palette_a_b_c');
  });
});

describe('cursorOnFocus', () => {
  const keys = ['a', 'b', 'c'];

  it('lands on the selection', () => {
    expect(cursorOnFocus(keys, new Set(['b']))).toBe(1);
  });

  it('starts at the first row with nothing selected', () => {
    expect(cursorOnFocus(keys, new Set())).toBe(0);
  });

  it('marks no row while the selection is in another list', () => {
    expect(cursorOnFocus(keys, new Set(['other']))).toBeNull();
  });

  it('has nowhere to go in an empty list', () => {
    expect(cursorOnFocus([], new Set())).toBeNull();
  });
});

describe('selectionIsHere', () => {
  it('holds with nothing selected, or some of it here', () => {
    expect(selectionIsHere(['a'], new Set())).toBe(true);
    expect(selectionIsHere(['a'], new Set(['a', 'z']))).toBe(true);
  });

  it('is false when it’s all in another list', () => {
    expect(selectionIsHere(['a'], new Set(['z']))).toBe(false);
  });
});

describe('sidewaysScrollBy', () => {
  const area = { left: 100, right: 500 };

  it('leaves a column in view', () => {
    expect(sidewaysScrollBy(area, { left: 150, right: 400 })).toBe(0);
  });

  it('brings one in from the left', () => {
    expect(sidewaysScrollBy(area, { left: 40, right: 200 })).toBe(-60);
  });

  it('brings one in from the right, by its right edge', () => {
    expect(sidewaysScrollBy(area, { left: 300, right: 600 })).toBe(100);
  });

  it('keeps a column wider than the view at its left edge', () => {
    expect(sidewaysScrollBy(area, { left: 200, right: 900 })).toBe(100);
  });
});

describe('arrivedRows', () => {
  const before = new Set(['a', 'b', 'c']);

  it('marks the rows in view that weren’t in the list before', () => {
    expect([...arrivedRows(before, ['a', 'new', 'b'])]).toEqual(['new']);
  });

  it('marks none on the first fill, or when nothing joined', () => {
    expect(arrivedRows(null, ['a']).size).toBe(0);
    expect(arrivedRows(new Set(), ['a']).size).toBe(0);
    expect(arrivedRows(before, ['a', 'b']).size).toBe(0);
  });

  it('marks none when every row in view is new (another list, a filter)', () => {
    expect(arrivedRows(before, ['x', 'y']).size).toBe(0);
  });
});
