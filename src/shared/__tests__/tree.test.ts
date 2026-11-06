import { describe, expect, it } from 'vitest';
import {
  expandedAfter,
  flattenTree,
  isUnder,
  pinnedRows,
  treeKeyStep,
  type TreeNode,
} from '../tree';

const leaf = (key: string): TreeNode<string> => ({ key, item: key });
const tree: TreeNode<string>[] = [
  {
    key: 'a',
    item: 'a',
    children: [{ key: 'b', item: 'b', children: [leaf('c')] }, leaf('d')],
  },
  leaf('e'),
];

describe('flattenTree', () => {
  it('shows only what’s expanded, at its level', () => {
    const rows = flattenTree(tree, new Set(['a']));
    expect(rows.map((row) => [row.key, row.level])).toEqual([
      ['a', 1],
      ['b', 2],
      ['d', 2],
      ['e', 1],
    ]);
    expect(rows[1].parentKey).toBe('a');
  });

  it('never calls a leaf expanded', () => {
    const rows = flattenTree(tree, new Set(['e']));
    expect(rows.find((row) => row.key === 'e')?.expanded).toBe(false);
  });
});

describe('expandedAfter', () => {
  it('opens and closes one node', () => {
    expect([...expandedAfter(new Set(), tree[0], true, false)]).toEqual(['a']);
    expect([
      ...expandedAfter(new Set(['a', 'b']), tree[0], false, false),
    ]).toEqual(['b']);
  });

  it('takes everything below with it when deep', () => {
    expect(expandedAfter(new Set(), tree[0], true, true)).toEqual(
      new Set(['a', 'b', 'c', 'd']),
    );
    expect(
      expandedAfter(new Set(['a', 'b', 'e']), tree[0], false, true),
    ).toEqual(new Set(['e']));
  });

  it('leaves the set it was given alone', () => {
    const expanded = new Set(['a']);
    expandedAfter(expanded, tree[0], false, false);
    expect(expanded.has('a')).toBe(true);
  });
});

describe('isUnder', () => {
  const rows = flattenTree(tree, new Set(['a', 'b']));
  const index = new Map(rows.map((row, i) => [row.key, i]));

  it('sees a row at any depth below', () => {
    expect(isUnder(rows, index, 'c', 'a')).toBe(true);
  });

  it('is false for the row itself and for others', () => {
    expect(isUnder(rows, index, 'a', 'a')).toBe(false);
    expect(isUnder(rows, index, 'e', 'a')).toBe(false);
  });
});

describe('treeKeyStep', () => {
  const rows = flattenTree(tree, new Set(['a']));
  const [open, closed, , last] = rows;

  it('→ expands, then steps in', () => {
    expect(treeKeyStep('ArrowRight', false, closed, true)).toEqual({
      kind: 'expand',
      deep: false,
    });
    expect(treeKeyStep('ArrowRight', false, open, true)).toEqual({
      kind: 'firstChild',
    });
  });

  it('⌥→ expands all below an open row too', () => {
    expect(treeKeyStep('ArrowRight', true, open, true)).toEqual({
      kind: 'expand',
      deep: true,
    });
  });

  it('← collapses, then steps out', () => {
    expect(treeKeyStep('ArrowLeft', false, open, true)).toEqual({
      kind: 'collapse',
      deep: false,
    });
    expect(treeKeyStep('ArrowLeft', false, closed, true)).toEqual({
      kind: 'parent',
    });
  });

  it('takes the arrows at the outline’s edges, doing nothing', () => {
    expect(treeKeyStep('ArrowRight', false, last, true)).toEqual({
      kind: 'hold',
    });
    expect(treeKeyStep('ArrowLeft', false, last, true)).toEqual({
      kind: 'hold',
    });
  });

  it('Enter toggles a row that only groups others', () => {
    expect(treeKeyStep('Enter', false, open, false)).toEqual({
      kind: 'toggle',
    });
    expect(treeKeyStep(' ', false, open, false)).toEqual({ kind: 'toggle' });
  });

  it('leaves Enter on a selectable row, and other keys, to the list', () => {
    expect(treeKeyStep('Enter', false, open, true)).toBeNull();
    expect(treeKeyStep('a', false, open, true)).toBeNull();
  });
});

describe('pinnedRows', () => {
  // Roots at rows 0 and 3, 30px each.
  const levels = [1, 2, 2, 1, 2].map((level) => ({ level }));
  const measures = (scrollTop: number) => ({
    scrollTop,
    indexAt: (offset: number) => Math.floor(offset / 30),
    offsetOf: (index: number) => index * 30,
    sizeOf: () => 30,
  });

  it('pins nothing at the very top of a root', () => {
    expect(pinnedRows(levels, measures(0))).toEqual([]);
    expect(pinnedRows([], measures(40))).toEqual([]);
  });

  it('pins the root its children scroll under', () => {
    expect(pinnedRows(levels, measures(40))).toEqual([{ index: 0, top: 0 }]);
  });

  it('lets the next root push it up as it arrives', () => {
    expect(pinnedRows(levels, measures(70))).toEqual([{ index: 0, top: -10 }]);
  });

  it('holds the last root in place', () => {
    expect(pinnedRows(levels, measures(100))).toEqual([{ index: 3, top: 0 }]);
  });

  // A section (0) with a group (1) of three issues, then a leaf issue (5).
  const nested = [1, 2, 3, 3, 3, 2].map((level) => ({ level }));

  it("stacks a row's parents, outermost first", () => {
    expect(pinnedRows(nested, measures(40))).toEqual([
      { index: 0, top: 0 },
      { index: 1, top: 30 },
    ]);
  });

  it('lets the row after a group push the group up under its section', () => {
    // The group's last issue (row 4) is under the stack; row 5 arrives.
    expect(pinnedRows(nested, measures(100))).toEqual([
      { index: 0, top: 0 },
      { index: 1, top: 20 },
    ]);
  });

  it('pins no leaf, and only as deep as asked', () => {
    expect(pinnedRows(nested, measures(130))).toEqual([{ index: 0, top: 0 }]);
    expect(pinnedRows(nested, measures(40), 1)).toEqual([{ index: 0, top: 0 }]);
  });
});
