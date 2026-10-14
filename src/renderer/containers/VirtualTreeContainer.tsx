import {
  useCallback,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import type { ListNavigation } from '../hooks/useListNavigation';
import type { VirtualWindow } from '../hooks/useVirtualWindow';
import {
  VirtualListContainer,
  type VirtualListHandle,
  type VirtualListItemState,
} from './VirtualListContainer';

export interface TreeNode<T> {
  key: string;
  item: T;
  children?: readonly TreeNode<T>[];
}

export interface VirtualTreeItemState extends VirtualListItemState {
  /** 1 for roots. */
  level: number;
  hasChildren: boolean;
  expanded: boolean;
  /** Expands or collapses this node (for a disclosure control). */
  toggle: () => void;
}

interface FlatNode<T> {
  key: string;
  item: T;
  level: number;
  parentKey: string | null;
  node: TreeNode<T>;
  hasChildren: boolean;
  expanded: boolean;
}

export interface VirtualTreeProps<T> {
  roots: readonly TreeNode<T>[];
  expanded: ReadonlySet<string>;
  onExpandedChange: (next: ReadonlySet<string>) => void;
  /** Height of a node's row (exact; trees use fixed rows). */
  rowSize: (item: T, level: number) => number;
  /** Nodes that only group others (headers) take focus but not selection. */
  isSelectable?: (item: T) => boolean;
  getLabel?: (item: T) => string;
  skipUnselectable?: boolean;
  vimKeys?: boolean;
  stickySelection?: boolean;
  onItemContextMenu?: (
    item: T,
    at: { x: number; y: number } | undefined,
  ) => void;
  /** Runs before the tree's own keys, with the item under the cursor. */
  onKeyDown?: (event: KeyboardEvent, focused: T | undefined) => boolean;
  /**
   * Runs before the tree's own click handling (Shift-click picking, ⌘-click);
   * return true when handled.
   */
  onItemMouseDown?: (item: T, event: MouseEvent) => boolean;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate?: (keys: string[]) => void;
  multiple?: boolean;
  label: string;
  renderItem: (item: T, state: VirtualTreeItemState) => ReactNode;
  empty?: ReactNode;
  /** Pin the current root's row at the top while its children scroll. */
  stickyRoots?: boolean;
  /** Scroll with the page around it (`VirtualListContainer`'s `outerScroll`). */
  outerScroll?: boolean;
  handleRef?: Ref<VirtualListHandle>;
}

function flatten<T>(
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

/**
 * A virtualised tree on top of VirtualListContainer, with the platform's
 * outline keys added:
 *
 *   →  expand, or step into the first child     ⌥→  expand all below
 *   ←  collapse, or step out to the parent      ⌥←  collapse all below
 *   Enter / Space on a group row toggles it; clicking a group row toggles it.
 */
export function VirtualTreeContainer<T>({
  roots,
  expanded,
  onExpandedChange,
  rowSize,
  isSelectable,
  getLabel,
  skipUnselectable,
  vimKeys,
  stickySelection,
  onItemContextMenu,
  onKeyDown: onKeyDownBefore,
  onItemMouseDown: onItemMouseDownBefore,
  selection,
  onSelectionChange,
  onActivate,
  multiple,
  label,
  renderItem,
  empty,
  stickyRoots,
  outerScroll,
  handleRef,
}: VirtualTreeProps<T>) {
  const flat = useMemo(() => flatten(roots, expanded), [roots, expanded]);
  const indexByKey = useMemo(
    () => new Map(flat.map((node, index) => [node.key, index])),
    [flat],
  );
  const navigationRef = useRef<ListNavigation | null>(null);

  const selectable = useCallback(
    (node: FlatNode<T>) => (isSelectable ? isSelectable(node.item) : true),
    [isSelectable],
  );

  const setExpanded = useCallback(
    (node: FlatNode<T>, open: boolean, deep = false) => {
      const next = new Set(expanded);
      const affected = deep
        ? [node.key, ...descendantKeys(node.node)]
        : [node.key];
      for (const key of affected) {
        if (open) next.add(key);
        else next.delete(key);
      }
      // Collapsing over the cursor moves it to the collapsed node.
      const navigation = navigationRef.current;
      if (!open && navigation && navigation.focusedKey !== null) {
        let cursor = flat[indexByKey.get(navigation.focusedKey) ?? -1];
        while (cursor && cursor.key !== node.key) {
          cursor = flat[indexByKey.get(cursor.parentKey ?? '') ?? -1];
        }
        if (cursor && navigation.focusedKey !== node.key) {
          navigation.moveTo(indexByKey.get(node.key) ?? -1, 'move');
        }
      }
      onExpandedChange(next);
    },
    [expanded, flat, indexByKey, onExpandedChange],
  );

  const onKeyDown = (event: KeyboardEvent, navigation: ListNavigation) => {
    navigationRef.current = navigation;
    const index = navigation.focusedIndex;
    const node = flat[index];
    if (onKeyDownBefore?.(event, node?.item)) return true;
    if (!node || event.metaKey || event.ctrlKey) return false;
    const deep = event.altKey;

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      if (node.hasChildren && (!node.expanded || deep)) {
        setExpanded(node, true, deep);
      } else if (node.expanded) navigation.moveTo(index + 1, 'select');
      return true;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      if (node.hasChildren && node.expanded) setExpanded(node, false, deep);
      else if (node.parentKey !== null) {
        navigation.moveTo(indexByKey.get(node.parentKey) ?? -1, 'select');
      }
      return true;
    }
    if (
      (event.key === 'Enter' || event.key === ' ') &&
      node.hasChildren &&
      !selectable(node)
    ) {
      event.preventDefault();
      setExpanded(node, !node.expanded);
      return true;
    }
    return false;
  };

  const getSticky = useCallback(
    (virtual: VirtualWindow) => {
      if (!stickyRoots || flat.length === 0) return null;
      const top = virtual.indexAt(virtual.scrollTop);
      if (top < 0) return null;
      let root = top;
      while (root > 0 && flat[root].level > 1) root--;
      if (virtual.scrollTop <= virtual.offsetOf(root)) return null;
      // The next root pushes the pinned one up as it arrives.
      let next = root + 1;
      while (next < flat.length && flat[next].level > 1) next++;
      const offset =
        next < flat.length
          ? Math.min(
              0,
              virtual.offsetOf(next) - virtual.scrollTop - virtual.sizeOf(root),
            )
          : 0;
      return { index: root, offset };
    },
    [stickyRoots, flat],
  );

  const stickyInset =
    stickyRoots && flat.length > 0 ? rowSize(flat[0].item, 1) : 0;

  return (
    <VirtualListContainer<FlatNode<T>>
      items={flat}
      getKey={(node) => node.key}
      estimateSize={(node) => rowSize(node.item, node.level)}
      isSelectable={selectable}
      getLabel={getLabel ? (node) => getLabel(node.item) : undefined}
      skipUnselectable={skipUnselectable}
      vimKeys={vimKeys}
      stickySelection={stickySelection}
      onItemContextMenu={
        onItemContextMenu
          ? (node, at) => onItemContextMenu(node.item, at)
          : undefined
      }
      selection={selection}
      onSelectionChange={onSelectionChange}
      onActivate={onActivate}
      multiple={multiple}
      label={label}
      role="tree"
      getAria={(node) => ({
        role: 'treeitem',
        level: node.level,
        expanded: node.hasChildren ? node.expanded : undefined,
      })}
      renderItem={(node, state) =>
        renderItem(node.item, {
          ...state,
          level: node.level,
          hasChildren: node.hasChildren,
          expanded: node.expanded,
          toggle: () => setExpanded(node, !node.expanded),
        })
      }
      empty={empty}
      onKeyDown={onKeyDown}
      onItemMouseDown={(node, index, event, navigation) => {
        navigationRef.current = navigation;
        if (onItemMouseDownBefore?.(node.item, event)) return true;
        if (event.button !== 0 || !node.hasChildren || selectable(node))
          return false;
        navigation.moveTo(index, 'move');
        setExpanded(node, !node.expanded, event.altKey);
        return true;
      }}
      getSticky={getSticky}
      stickyInset={stickyInset}
      outerScroll={outerScroll}
      handleRef={handleRef}
    />
  );
}
