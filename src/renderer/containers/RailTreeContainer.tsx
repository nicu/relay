import { useMemo, type ReactNode } from 'react';
import { flattenTree, type TreeNode } from '../../shared/tree';
import { useTokenPx } from '../hooks/useTokenPx';
import { BoundedListLayout } from '../layouts/BoundedListLayout';
import type { MenuPoint } from '../primitives';
import { RAIL_ROWS } from './RailListContainer';
import { NO_SELECTION } from './VirtualListContainer';
import {
  VirtualTreeContainer,
  type VirtualTreeItemState,
} from './VirtualTreeContainer';

/**
 * A rail section's items as a tree (Connections), at most `RAIL_ROWS` rows
 * tall: `RailListContainer`'s clicks, Enter and menus, plus the outline
 * keys (→ shows a row's children, ← hides them) and the chevron a row
 * draws (`data-fold`), which folds instead of opening.
 */
export function RailTreeContainer<T>({
  roots,
  expanded,
  onExpandedChange,
  getLabel,
  label,
  renderItem,
  onOpen,
  onMenu,
}: {
  roots: readonly TreeNode<T>[];
  expanded: ReadonlySet<string>;
  onExpandedChange: (next: ReadonlySet<string>) => void;
  /** Text for type-to-find. */
  getLabel: (item: T) => string;
  /** The tree's accessible name (the section's title). */
  label: string;
  renderItem: (item: T, state: VirtualTreeItemState) => ReactNode;
  onOpen?: (item: T) => void;
  onMenu?: (item: T, at: MenuPoint | undefined) => void;
}) {
  const rowHeight = useTokenPx('--rail-item-h');
  const shown = useMemo(() => flattenTree(roots, expanded), [roots, expanded]);
  if (roots.length === 0) return null;
  return (
    <BoundedListLayout
      height={Math.min(shown.length, RAIL_ROWS) * rowHeight}
      bleed
    >
      <VirtualTreeContainer<T>
        roots={roots}
        expanded={expanded}
        onExpandedChange={onExpandedChange}
        rowSize={() => rowHeight}
        isSelectable={() => !!onOpen || !!onMenu}
        multiple={false}
        selection={NO_SELECTION}
        onSelectionChange={() => undefined}
        onActivate={(keys) => {
          const node = shown.find((one) => one.key === keys[0]);
          if (node) onOpen?.(node.item);
        }}
        onItemMouseDown={(item, event) => {
          // Its chevron folds it; the tree's own keys do the rest.
          if ((event.target as Element).closest('[data-fold]')) return true;
          if (event.button === 0 && !event.shiftKey) onOpen?.(item);
          return false;
        }}
        onItemContextMenu={onMenu}
        getLabel={getLabel}
        label={label}
        renderItem={renderItem}
        pointerMovesCursor
      />
    </BoundedListLayout>
  );
}
