import type { MouseEvent, ReactNode } from 'react';
import { useArrivedRows } from '../hooks/useArrivedRows';
import {
  useVirtualList,
  type VirtualListHandle,
  type VirtualListOptions,
  type VirtualListItemState,
} from '../hooks/useVirtualList';
import type { VirtualWindow } from '../hooks/useVirtualWindow';
import {
  VirtualListLayout,
  type VirtualRowSlot,
} from '../layouts/VirtualListLayout';
import { virtualRowId } from '../lib/virtualList';

export type { VirtualListHandle, VirtualListItemState };

export interface VirtualListAria {
  role: 'option' | 'treeitem';
  level?: number;
  expanded?: boolean;
}

export interface VirtualListProps<T> extends VirtualListOptions<T> {
  /** Accessible name of the list. */
  label: string;
  role?: 'listbox' | 'tree';
  getAria?: (item: T) => VirtualListAria;
  inset?: 'none' | 'cards';
  renderItem: (item: T, state: VirtualListItemState) => ReactNode;
  empty?: ReactNode;
  /**
   * Rows to pin at the top (a group header, a tree row's parents), outermost
   * first, each with its `top` in the stack (less when pushed up).
   */
  getSticky?: (
    virtual: VirtualWindow,
  ) => readonly { index: number; top: number }[];
}

/** For lists that move a cursor but never select (threads, rail sections). */
export const NO_SELECTION: ReadonlySet<string> = new Set();

/**
 * A virtualised, keyboard-driven list with desktop selection. Generic over
 * the item type: callers say how to key, size and draw an item, and own the
 * selection. Trees and boards build on it.
 */
export function VirtualListContainer<T>(props: VirtualListProps<T>) {
  const {
    items,
    measure,
    onItemContextMenu,
    selection,
    multiple,
    label,
    role = 'listbox',
    getAria,
    inset,
    renderItem,
    empty,
    getSticky,
    autoFocus,
    outerScroll,
  } = props;
  const list = useVirtualList(props);
  const {
    scrollRef,
    listId,
    virtual,
    navigation,
    mouseDown,
    pointerMove,
    pointerLeave,
    stateOf,
  } = list;
  const { focusedKey } = navigation;
  const arrived = useArrivedRows(
    items,
    props.getKey,
    virtual.items.map((row) => row.key),
  );

  const rows: VirtualRowSlot[] = virtual.items.map(
    ({ index, key, start, size }) => {
      const item = items[index];
      const aria = getAria?.(item) ?? { role: 'option' as const };
      return {
        key,
        id: virtualRowId(listId, key),
        start,
        height: measure ? undefined : size,
        arrived: arrived.has(key),
        measureRef: measure ? virtual.measureRef : undefined,
        aria: { ...aria, selected: selection.has(key) },
        onMouseDown: mouseDown(index),
        onMouseMove: () => pointerMove(index),
        onDoubleClick: () => navigation.onDoubleClick(index),
        onContextMenu: onItemContextMenu
          ? (event: MouseEvent) => {
              event.preventDefault();
              onItemContextMenu(item, undefined);
            }
          : undefined,
        content: renderItem(item, stateOf(index)),
      };
    },
  );

  const sticky = (getSticky?.(virtual) ?? []).map((pinned) => ({
    key: props.getKey(items[pinned.index]),
    content: renderItem(items[pinned.index], stateOf(pinned.index)),
    top: pinned.top,
    // The row's own height, so the pinned copy matches it in the list.
    height: virtual.sizeOf(pinned.index),
    onMouseDown: mouseDown(pinned.index),
  }));

  return (
    <VirtualListLayout
      scrollRef={scrollRef}
      role={role}
      label={label}
      multiselectable={multiple !== false}
      activeDescendant={
        focusedKey === null ? undefined : virtualRowId(listId, focusedKey)
      }
      totalSize={virtual.totalSize}
      rows={rows}
      sticky={sticky}
      inset={inset}
      outerScroll={outerScroll}
      findSource={list.findSource}
      empty={empty}
      onKeyDown={list.handleKeyDown}
      onFocus={list.handleFocus}
      onMouseDownCapture={list.handlePress}
      onBlur={list.handleBlur}
      onMouseLeave={pointerLeave}
      autoFocus={autoFocus}
    />
  );
}
