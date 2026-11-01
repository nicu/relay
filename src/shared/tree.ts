// An outline as plain data: flattening what's expanded, what expanding
// changes, what the outline keys do, and which root stays pinned.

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

/** Where the rows are, for pinning a root (`VirtualWindow`'s measures). */
export interface RowMeasures {
  scrollTop: number;
  indexAt: (offset: number) => number;
  offsetOf: (index: number) => number;
  sizeOf: (index: number) => number;
}

/**
 * The root to pin at the top while its children scroll, and how far the next
 * root has pushed it up as it arrives.
 */
export function pinnedRoot(
  levels: readonly { level: number }[],
  { scrollTop, indexAt, offsetOf, sizeOf }: RowMeasures,
) {
  if (levels.length === 0) return null;
  const top = indexAt(scrollTop);
  if (top < 0) return null;
  let root = top;
  while (root > 0 && levels[root].level > 1) root--;
  if (scrollTop <= offsetOf(root)) return null;
  let next = root + 1;
  while (next < levels.length && levels[next].level > 1) next++;
  const offset =
    next < levels.length
      ? Math.min(0, offsetOf(next) - scrollTop - sizeOf(root))
      : 0;
  return { index: root, offset };
}
