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
import type { StickyGroup } from '../../shared/tree';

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
   * Rows that stick at the top while the rows under them scroll (a group's
   * header, a tree row's parents), for the rows drawn: each with the span
   * of its group and the `top` it sticks below.
   */
  getSticky?: (
    virtual: VirtualWindow,
    drawn: readonly number[],
  ) => readonly StickyGroup[];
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

  const slotOf = (index: number): VirtualRowSlot => {
    const item = items[index];
    const key = props.getKey(item);
    const aria = getAria?.(item) ?? { role: 'option' as const };
    return {
      key,
      id: virtualRowId(listId, key),
      start: virtual.offsetOf(index),
      height: measure ? undefined : virtual.sizeOf(index),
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
  };

  // A row that sticks is drawn in its group's span, whether or not it's in
  // the window: the browser keeps it at the top while its rows scroll. Rows
  // stay in order, so the page reads (and finds) them as listed.
  const drawn = virtual.items.map((row) => row.index);
  const groups = new Map(
    (getSticky?.(virtual, drawn) ?? []).map((group) => [group.index, group]),
  );
  const rows = [...new Set([...drawn, ...groups.keys()])]
    .sort((a, b) => a - b)
    .map((index) => {
      const group = groups.get(index);
      const slot = slotOf(index);
      return group
        ? {
            ...slot,
            stick: { start: group.start, end: group.end, top: group.top },
          }
        : slot;
    });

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
