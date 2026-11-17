// An outline as plain data: flattening what's expanded, what expanding
// changes, what the outline keys do, and which rows stick.

export interface TreeNode<T> {
  key: string;
  item: T;
  children?: readonly TreeNode<T>[];
}

/** A group row's key: never a row's under it. */
export const groupKey = (id: string) => `group:${id}`;

/** A node as a row: where it sits among the rows shown. */
export interface FlatNode<T> {
  key: string;
  item: T;
  level: number;
  parentKey: string | null;
  node: TreeNode<T>;
  hasChildren: boolean;
  expanded: boolean;
}

export function flattenTree<T>(
  roots: readonly TreeNode<T>[],
  expanded: ReadonlySet<string>,
): FlatNode<T>[] {
  const out: FlatNode<T>[] = [];
  const walk = (
    nodes: readonly TreeNode<T>[],
    level: number,
    parentKey: string | null,
  ) => {
    for (const node of nodes) {
      const hasChildren = (node.children?.length ?? 0) > 0;
      const open = hasChildren && expanded.has(node.key);
      out.push({
        key: node.key,
        item: node.item,
        level,
        parentKey,
        node,
        hasChildren,
        expanded: open,
      });
      if (open) walk(node.children ?? [], level + 1, node.key);
    }
  };
  walk(roots, 1, null);
  return out;
}

function descendantKeys<T>(node: TreeNode<T>): string[] {
  return (node.children ?? []).flatMap((child) => [
    child.key,
    ...descendantKeys(child),
  ]);
}

/** The expanded keys once a node opens or closes; `deep`, all below it too. */
export function expandedAfter<T>(
  expanded: ReadonlySet<string>,
  node: TreeNode<T>,
  open: boolean,
  deep: boolean,
) {
  const next = new Set(expanded);
  for (const key of deep ? [node.key, ...descendantKeys(node)] : [node.key]) {
    if (open) next.add(key);
    else next.delete(key);
  }
  return next;
}

/** Whether a shown row sits somewhere under `ancestor`. */
export function isUnder<T>(
  flat: readonly FlatNode<T>[],
  indexByKey: ReadonlyMap<string, number>,
  key: string,
  ancestor: string,
) {
  if (key === ancestor) return false;
  let row = flat[indexByKey.get(key) ?? -1];
  while (row && row.key !== ancestor) {
    row = flat[indexByKey.get(row.parentKey ?? '') ?? -1];
  }
  return !!row;
}

/** What an outline key does to the row under the cursor. */
export type TreeKeyStep =
  | { kind: 'expand'; deep: boolean }
  | { kind: 'collapse'; deep: boolean }
  | { kind: 'firstChild' }
  | { kind: 'parent' }
  | { kind: 'toggle' }
  /** Taken, and nothing happens. */
  | { kind: 'hold' };

/**
 * The outline keys: → expands or steps into the first child, ← collapses or
 * steps out to the parent (`deep`: all levels), Enter or Space toggles a row
 * that only groups others. Null leaves the key to the list.
 */
export function treeKeyStep<T>(
  key: string,
  deep: boolean,
  node: FlatNode<T>,
  selectable: boolean,
): TreeKeyStep | null {
  if (key === 'ArrowRight') {
    if (node.hasChildren && (!node.expanded || deep))
      return { kind: 'expand', deep };
    return node.expanded ? { kind: 'firstChild' } : { kind: 'hold' };
  }
  if (key === 'ArrowLeft') {
    if (node.hasChildren && node.expanded) return { kind: 'collapse', deep };
    return node.parentKey !== null ? { kind: 'parent' } : { kind: 'hold' };
  }
  if ((key === 'Enter' || key === ' ') && node.hasChildren && !selectable) {
    return { kind: 'toggle' };
  }
  return null;
}

/** Each row's parent and where its children end, worked out once per rows. */
export interface TreeSpans {
  /** The row's parent row, or -1 for a root. */
  parent: number[];
  /** The first row after its children (itself + 1 when it has none). */
  end: number[];
}

export function treeSpans(levels: readonly { level: number }[]): TreeSpans {
  const parent = levels.map(() => -1);
  const end = levels.map((_, index) => index + 1);
  const open: number[] = [];
  levels.forEach(({ level }, index) => {
    while (open.length > 0 && levels[open[open.length - 1]].level >= level)
      end[open.pop()!] = index;
    parent[index] = open.length > 0 ? open[open.length - 1] : -1;
    open.push(index);
  });
  for (const index of open) end[index] = levels.length;
  return { parent, end };
}

/** Where the rows are (`VirtualWindow`'s measures). */
export interface RowMeasures {
  offsetOf: (index: number) => number;
  sizeOf: (index: number) => number;
}

/**
 * A row that sticks while its children scroll: from `start` to `end` (px)
 * its group spans, and `top` it sticks below (its sticking parents).
 */
export interface StickyGroup {
  index: number;
  start: number;
  end: number;
  top: number;
}

/**
 * The rows that stick over the rows drawn, outermost first: each drawn row's
 * parents (and itself, when it holds rows) down to `maxLevel`, as VS Code's
 * sticky scroll stacks them. The browser pins each in its group's span, so
 * the row after a group pushes it up as it arrives, at every frame.
 */
export function stickyGroups(
  levels: readonly { level: number }[],
  { parent, end }: TreeSpans,
  drawn: readonly number[],
  { offsetOf, sizeOf }: RowMeasures,
  maxLevel = Infinity,
): StickyGroup[] {
  const holds = (index: number) =>
    levels[index].level <= maxLevel && end[index] > index + 1;
  const found = new Set<number>();
  for (const index of drawn) {
    for (let row = index; row >= 0; row = parent[row]) {
      if (found.has(row)) break;
      if (holds(row)) found.add(row);
    }
  }
  const top = (index: number) => {
    let height = 0;
    for (let row = parent[index]; row >= 0; row = parent[row])
      if (levels[row].level <= maxLevel) height += sizeOf(row);
    return height;
  };
  return [...found]
    .sort((a, b) => a - b)
    .map((index) => {
      const last = end[index] - 1;
      return {
        index,
        start: offsetOf(index),
        end: offsetOf(last) + sizeOf(last),
        top: top(index),
      };
    });
}
