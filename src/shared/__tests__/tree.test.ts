import { describe, expect, it } from 'vitest';
import {
  expandedAfter,
  flattenTree,
  isUnder,
  stickyGroups,
  treeSpans,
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

describe('treeSpans', () => {
  it("knows each row's parent and where its children end", () => {
    const levels = [1, 2, 3, 3, 2, 1].map((level) => ({ level }));
    expect(treeSpans(levels)).toEqual({
      parent: [-1, 0, 1, 1, 0, -1],
      end: [5, 4, 3, 4, 5, 6],
    });
  });
});

describe('stickyGroups', () => {
  // 30px rows.
  const measures = {
    offsetOf: (index: number) => index * 30,
    sizeOf: () => 30,
  };
  const groups = (levels: number[], drawn: number[], maxLevel?: number) => {
    const rows = levels.map((level) => ({ level }));
    return stickyGroups(rows, treeSpans(rows), drawn, measures, maxLevel);
  };

  it('sticks the root over the rows drawn, across its children', () => {
    // Roots at rows 0 and 3; only row 4 drawn: root 3, from 90 to 150px.
    expect(groups([1, 2, 2, 1, 2], [4])).toEqual([
      { index: 3, start: 90, end: 150, top: 0 },
    ]);
  });

  it('sticks each root whose rows are drawn, in order', () => {
    expect(groups([1, 2, 2, 1, 2], [1, 2, 3])).toEqual([
      { index: 0, start: 0, end: 90, top: 0 },
      { index: 3, start: 90, end: 150, top: 0 },
    ]);
  });

  // A section (0) with a group (1) of three issues, then a leaf issue (5).
  const nested = [1, 2, 3, 3, 3, 2];

  it("stacks a row's parents, each under the ones over it", () => {
    expect(groups(nested, [3])).toEqual([
      { index: 0, start: 0, end: 180, top: 0 },
      { index: 1, start: 30, end: 150, top: 30 },
    ]);
  });

  it('sticks no leaf, nor a group with nothing under it, and only as deep as asked', () => {
    expect(groups(nested, [5])).toEqual([
      { index: 0, start: 0, end: 180, top: 0 },
    ]);
    expect(groups(nested, [3], 1)).toEqual([
      { index: 0, start: 0, end: 180, top: 0 },
    ]);
    expect(groups([1, 1, 2], [0])).toEqual([]);
  });
});
