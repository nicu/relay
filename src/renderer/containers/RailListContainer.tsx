import { useMemo, type MouseEvent, type ReactNode } from 'react';
import { useTokenPx } from '../hooks/useTokenPx';
import { BoundedListLayout } from '../layouts/BoundedListLayout';
import type { MenuPoint } from '../primitives';
import {
  NO_SELECTION,
  VirtualListContainer,
  type VirtualListItemState,
} from './VirtualListContainer';

/** Rows a rail section shows before its list scrolls. */
export const RAIL_ROWS = 8;

/**
 * A rail section's items (Releases, Development, Links, Related) as a
 * virtual list of at most `RAIL_ROWS` rows: a click or Enter opens one, a
 * right-click, ⇧F10 or the Menu key its menu; a cursor, no selection,
 * which the pointer moves as in a menu (one highlight, never two); rows
 * `selected` show chosen, though a click doesn't select.
 */
export function RailListContainer<T>({
  items,
  getKey,
  getLabel,
  label,
  renderItem,
  onOpen,
  onMenu,
  isSelectable,
  selected,
  maxRows = RAIL_ROWS,
}: {
  items: readonly T[];
  getKey: (item: T) => string;
  /** Text for type-to-find. */
  getLabel: (item: T) => string;
  /** The list's accessible name (the section's title). */
  label: string;
  renderItem: (item: T, state: VirtualListItemState) => ReactNode;
  /** Opens an item (`tab`: ⌘- or Ctrl-clicked, for a new tab); none for items that only show. */
  onOpen?: (item: T, how?: { tab: boolean }) => void;
  onMenu?: (item: T, at: MenuPoint | undefined) => void;
  /** How many rows show before it scrolls (a dialog has room for more). */
  maxRows?: number;
  /** Rows the cursor stops on; others only show (a group's name). */
  isSelectable?: (item: T) => boolean;
  /**
   * Keys of the rows chosen (the releases the page is filtered by): the
   * list's selection, drawn by `renderItem` from its state's `selected`.
   */
  selected?: readonly string[];
}) {
  const rowHeight = useTokenPx('--row-h');
  const selection = useMemo(
    () => (selected?.length ? new Set(selected) : NO_SELECTION),
    [selected],
  );
  if (items.length === 0) return null;
  return (
    <BoundedListLayout
      height={Math.min(items.length, maxRows) * rowHeight}
      bleed
    >
      <VirtualListContainer<T>
        items={items}
        getKey={getKey}
        estimateSize={() => rowHeight}
        isSelectable={(item) =>
          (!!onOpen || !!onMenu) && (isSelectable?.(item) ?? true)
        }
        multiple={false}
        selection={selection}
        onSelectionChange={() => undefined}
        onActivate={(keys) => {
          const item = items.find((one) => getKey(one) === keys[0]);
          if (item && (isSelectable?.(item) ?? true)) onOpen?.(item);
        }}
        onItemMouseDown={(item, _index, event: MouseEvent) => {
          if (isSelectable && !isSelectable(item)) return false;
          if (event.button === 0 && !event.shiftKey)
            onOpen?.(item, { tab: event.metaKey || event.ctrlKey });
          return false;
        }}
        onItemContextMenu={
          onMenu &&
          ((item, at) => {
            if (!isSelectable || isSelectable(item)) onMenu(item, at);
          })
        }
        getLabel={getLabel}
        label={label}
        renderItem={renderItem}
        pointerMovesCursor
      />
    </BoundedListLayout>
  );
}
