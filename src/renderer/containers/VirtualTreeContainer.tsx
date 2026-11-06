import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import type { FlatNode, TreeNode } from '../../shared/tree';
import { useVirtualTree } from '../hooks/useVirtualTree';
import {
  VirtualListContainer,
  type VirtualListHandle,
  type VirtualListItemState,
} from './VirtualListContainer';

export type { TreeNode };

export interface VirtualTreeItemState extends VirtualListItemState {
  /** 1 for roots. */
  level: number;
  hasChildren: boolean;
  expanded: boolean;
  /** Expands or collapses this node (for a disclosure control). */
  toggle: () => void;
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
  /**
   * Pin every row with children while they scroll, its parents stacked above
   * it, as VS Code's sticky scroll does (the sidebar).
   */
  stickyParents?: boolean;
  /** Scroll with the page around it (`VirtualListContainer`'s `outerScroll`). */
  outerScroll?: boolean;
  /** The pointer moves the cursor, as in a menu (`useVirtualList`). */
  pointerMovesCursor?: boolean;
  handleRef?: Ref<VirtualListHandle>;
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
  stickyParents,
  outerScroll,
  pointerMovesCursor,
  handleRef,
}: VirtualTreeProps<T>) {
  const {
    flat,
    selectable,
    setExpanded,
    onKeyDown,
    onItemMouseDown,
    getSticky,
    stickyHeightOf,
  } = useVirtualTree({
    roots,
    expanded,
    onExpandedChange,
    isSelectable,
    onKeyDown: onKeyDownBefore,
    onItemMouseDown: onItemMouseDownBefore,
    stickyRoots,
    stickyParents,
  });

  const stickyInset = (index: number) =>
    stickyHeightOf(index, (row) => rowSize(flat[row].item, flat[row].level));

  return (
    <VirtualListContainer<FlatNode<T>>
      items={flat}
      getKey={(node) => node.key}
      estimateSize={(node) => rowSize(node.item, node.level)}
      isSelectable={selectable}
      getLabel={getLabel ? (node) => getLabel(node.item) : undefined}
      skipUnselectable={skipUnselectable}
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
      onItemMouseDown={onItemMouseDown}
      getSticky={getSticky}
      stickyInset={stickyInset}
      outerScroll={outerScroll}
      pointerMovesCursor={pointerMovesCursor}
      handleRef={handleRef}
    />
  );
}
