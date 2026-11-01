import {
  useCallback,
  useMemo,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import {
  expandedAfter,
  flattenTree,
  isUnder,
  pinnedRoot,
  treeKeyStep,
  type FlatNode,
  type TreeNode,
} from '../../shared/tree';
import type { ListNavigation } from './useListNavigation';
import type { VirtualWindow } from './useVirtualWindow';

/**
 * A tree's rows and what it adds to a list: expanding and collapsing, the
 * outline keys, and the root pinned while its children scroll.
 */
export function useVirtualTree<T>({
  roots,
  expanded,
  onExpandedChange,
  isSelectable,
  onKeyDown: onKeyDownBefore,
  onItemMouseDown: onItemMouseDownBefore,
  stickyRoots,
}: {
  roots: readonly TreeNode<T>[];
  expanded: ReadonlySet<string>;
  onExpandedChange: (next: ReadonlySet<string>) => void;
  isSelectable?: (item: T) => boolean;
  onKeyDown?: (event: KeyboardEvent, focused: T | undefined) => boolean;
  onItemMouseDown?: (item: T, event: MouseEvent) => boolean;
  stickyRoots?: boolean;
}) {
  const flat = useMemo(() => flattenTree(roots, expanded), [roots, expanded]);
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
      // Collapsing over the cursor moves it to the collapsed node.
      const navigation = navigationRef.current;
      if (
        !open &&
        navigation &&
        navigation.focusedKey !== null &&
        isUnder(flat, indexByKey, navigation.focusedKey, node.key)
      ) {
        navigation.moveTo(indexByKey.get(node.key) ?? -1, 'move');
      }
      onExpandedChange(expandedAfter(expanded, node.node, open, deep));
    },
    [expanded, flat, indexByKey, onExpandedChange],
  );

  const onKeyDown = (event: KeyboardEvent, navigation: ListNavigation) => {
    navigationRef.current = navigation;
    const index = navigation.focusedIndex;
    const node = flat[index];
    if (onKeyDownBefore?.(event, node?.item)) return true;
    if (!node || event.metaKey || event.ctrlKey) return false;
    const step = treeKeyStep(event.key, event.altKey, node, selectable(node));
    if (!step) return false;
    event.preventDefault();
    if (step.kind === 'expand') setExpanded(node, true, step.deep);
    else if (step.kind === 'collapse') setExpanded(node, false, step.deep);
    else if (step.kind === 'toggle') setExpanded(node, !node.expanded);
    else if (step.kind === 'firstChild') navigation.moveTo(index + 1, 'select');
    else if (step.kind === 'parent') {
      navigation.moveTo(indexByKey.get(node.parentKey ?? '') ?? -1, 'select');
    }
    return true;
  };

  const onItemMouseDown = (
    node: FlatNode<T>,
    index: number,
    event: MouseEvent,
    navigation: ListNavigation,
  ) => {
    navigationRef.current = navigation;
    if (onItemMouseDownBefore?.(node.item, event)) return true;
    if (event.button !== 0 || !node.hasChildren || selectable(node))
      return false;
    navigation.moveTo(index, 'move');
    setExpanded(node, !node.expanded, event.altKey);
    return true;
  };

  const getSticky = useCallback(
    (virtual: VirtualWindow) =>
      stickyRoots ? pinnedRoot(flat, virtual) : null,
    [stickyRoots, flat],
  );

  return {
    flat,
    selectable,
    setExpanded,
    onKeyDown,
    onItemMouseDown,
    getSticky,
  };
}
