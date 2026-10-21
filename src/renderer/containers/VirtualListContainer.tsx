import { isEditable } from '../hooks/useKeymap';
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import {
  useListNavigation,
  type ListNavigation,
  type SelectMode,
} from '../hooks/useListNavigation';
import { usePlatform } from '../hooks/usePlatform';
import {
  useVirtualWindow,
  type VirtualWindow,
} from '../hooks/useVirtualWindow';
import {
  VirtualListLayout,
  type VirtualRowSlot,
} from '../layouts/VirtualListLayout';

export interface VirtualListItemState {
  index: number;
  selected: boolean;
  /** The keyboard cursor is on this row and the list has focus. */
  focused: boolean;
  /** The list has keyboard focus (selection shows at full strength). */
  active: boolean;
}

/** Imperative access for parents that coordinate several lists (a board). */
/**
 * Scrolls the nearest sideways scroller (a board) so `element` (a column)
 * is in view; up and down stay as they are.
 */
function revealSideways(element: HTMLElement) {
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (box.scrollWidth <= box.clientWidth) continue;
    const overflow = getComputedStyle(box).overflowX;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    const area = box.getBoundingClientRect();
    const own = element.getBoundingClientRect();
    if (own.left < area.left) box.scrollLeft -= area.left - own.left;
    else if (own.right > area.right)
      box.scrollLeft += Math.min(own.right - area.right, own.left - area.left);
    return;
  }
}

export interface VirtualListHandle {
  /** Gives the list keyboard focus, and brings it into view sideways. */
  focus(): void;
  /** Moves the cursor to a row, changing the selection per `mode`. */
  moveTo(index: number, mode?: SelectMode): void;
  focusedIndex(): number;
  /** Index of the first row whose bottom is below the viewport top + `offset`. */
  indexAtViewportOffset(offset: number): number;
  /** Viewport-relative top of a row, to line rows up across lists. */
  viewportOffsetOf(index: number): number;
  /**
   * Puts the cursor on a row (no selection change) and scrolls it to the
   * top unless it's in view: an entry to read (the event Inbox opened).
   */
  reveal(index: number): void;
  /** Scrolls to the end, following it again (`followEnd`). */
  scrollToEnd(): void;
}

export interface VirtualListAria {
  role: 'option' | 'treeitem';
  level?: number;
  expanded?: boolean;
}

export interface VirtualListProps<T> {
  items: readonly T[];
  getKey: (item: T) => string;
  /** Exact height of fixed rows, or a first guess when `measure` is on. */
  estimateSize: (item: T) => number;
  measure?: boolean;
  gap?: number;
  paddingStart?: number;
  paddingEnd?: number;
  isSelectable?: (item: T) => boolean;
  /** Text for type-to-find. */
  getLabel?: (item: T) => string;
  /** Arrow keys skip unselectable rows (group headers). */
  skipUnselectable?: boolean;
  /** J / K act as ↓ / ↑. */
  vimKeys?: boolean;
  /** Plain arrows move the cursor without replacing the selection. */
  stickySelection?: boolean;
  /**
   * Right-click on a row, or ⇧F10 / the Menu key on the cursor's row. `at` is
   * the pointer, or under the row for the keyboard.
   */
  onItemContextMenu?: (
    item: T,
    at: { x: number; y: number } | undefined,
  ) => void;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate?: (keys: string[]) => void;
  multiple?: boolean;
  /** Accessible name of the list. */
  label: string;
  role?: 'listbox' | 'tree';
  getAria?: (item: T) => VirtualListAria;
  inset?: 'none' | 'cards';
  renderItem: (item: T, state: VirtualListItemState) => ReactNode;
  empty?: ReactNode;
  /** Runs before the built-in keys; return true when handled. */
  onKeyDown?: (event: KeyboardEvent, navigation: ListNavigation) => boolean;
  /** Runs before the built-in click handling; return true when handled. */
  onItemMouseDown?: (
    item: T,
    index: number,
    event: MouseEvent,
    navigation: ListNavigation,
  ) => boolean;
  /** A row to pin at the top (a group header), and how far to push it up. */
  getSticky?: (
    virtual: VirtualWindow,
  ) => { index: number; offset: number } | null;
  /** Height kept clear at the top when scrolling the cursor into view. */
  stickyInset?: number;
  /** Takes focus when the float it's in opens (a picker's list). */
  autoFocus?: boolean;
  /**
   * Scroll with the nearest scrolling ancestor (a page whose header scrolls
   * away above the list) instead of a box of its own.
   */
  outerScroll?: boolean;
  /**
   * Kept at the end while the user is there (a chat): rows that come or
   * grow keep the newest in view; scrolled up to read, it stays put.
   */
  followEnd?: boolean;
  handleRef?: Ref<VirtualListHandle>;
}

/** For lists that move a cursor but never select (threads, rail sections). */
export const NO_SELECTION: ReadonlySet<string> = new Set();

const toId = (key: string) => key.replace(/[^\w-]/g, '_');

/**
 * A virtualised, keyboard-driven list with desktop selection. Generic over
 * the item type: callers say how to key, size and draw an item, and own the
 * selection. Trees and boards build on it.
 */
export function VirtualListContainer<T>({
  items,
  getKey,
  estimateSize,
  measure,
  gap,
  paddingStart,
  paddingEnd,
  isSelectable,
  getLabel,
  skipUnselectable,
  vimKeys,
  stickySelection,
  onItemContextMenu,
  selection,
  onSelectionChange,
  onActivate,
  multiple,
  label,
  role = 'listbox',
  getAria,
  inset,
  renderItem,
  empty,
  onKeyDown,
  onItemMouseDown,
  getSticky,
  stickyInset = 0,
  autoFocus,
  outerScroll,
  followEnd,
  handleRef,
}: VirtualListProps<T>) {
  const { platform } = usePlatform();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const listId = useId();

  const keys = items.map(getKey);
  const virtual = useVirtualWindow({
    scrollRef,
    keys,
    estimateSize: (index) => estimateSize(items[index]),
    measure,
    gap,
    paddingStart,
    paddingEnd,
    outerScroll,
    followEnd,
  });

  const navigation = useListNavigation({
    keys,
    isSelectable: (index) => (isSelectable ? isSelectable(items[index]) : true),
    getLabel: getLabel ? (index) => getLabel(items[index]) : undefined,
    selection,
    onSelectionChange,
    onActivate,
    multiple,
    platform,
    skipUnselectable,
    vimKeys,
    stickySelection,
    pageSize: () => {
      const rowSize = virtual.sizeOf(Math.max(0, navigation.focusedIndex)) || 1;
      return Math.floor(virtual.viewportSize / rowSize);
    },
  });

  // Keep the cursor visible whenever it moves (`reveal` has scrolled already).
  const { focusedKey, focusedIndex } = navigation;
  const revealing = useRef(false);
  useEffect(() => {
    if (revealing.current) {
      revealing.current = false;
      return;
    }
    if (focusedIndex >= 0) virtual.scrollIntoView(focusedIndex, stickyInset);
    // Only on cursor moves, not when data refreshes shift the rows.
  }, [focusedKey]);

  useImperativeHandle(
    handleRef,
    () => ({
      focus: () => {
        const element = scrollRef.current;
        if (!element) return;
        element.focus({ preventScroll: true });
        revealSideways(element);
      },
      moveTo: (index, mode = 'select') => navigation.moveTo(index, mode),
      focusedIndex: () => navigation.focusedIndex,
      // From the scroller's live position: two quick pages in a row.
      indexAtViewportOffset: (offset) =>
        virtual.indexAt(virtual.liveScrollTop() + offset),
      viewportOffsetOf: (index) =>
        virtual.offsetOf(index) - virtual.liveScrollTop(),
      reveal: (index) => {
        revealing.current = keys[index] !== navigation.focusedKey;
        navigation.moveTo(index, 'move');
        virtual.scrollIntoView(index, stickyInset, 'start');
      },
      scrollToEnd: () => virtual.scrollToEnd(),
    }),
    [navigation, virtual, keys, stickyInset],
  );

  const handleKeyDown = (event: KeyboardEvent) => {
    // Typing in a field inside a row (a comment being edited): the field's
    // keys, not the list's (Space, arrows, Enter).
    if (event.target !== event.currentTarget && isEditable(event.target))
      return;
    if (onKeyDown?.(event, navigation)) return;
    const index = navigation.focusedIndex;
    if (
      onItemContextMenu &&
      index >= 0 &&
      (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
    ) {
      event.preventDefault();
      const row = document.getElementById(`${listId}-${toId(keys[index])}`);
      const rect = row?.getBoundingClientRect();
      onItemContextMenu(
        items[index],
        rect ? { x: rect.left + 24, y: rect.bottom - 4 } : undefined,
      );
      return;
    }
    if (navigation.onKeyDown(event)) event.stopPropagation();
  };

  // A picker's list that appears inside an open float (a value picker in
  // a condition group) takes the keys, unless a field there has them; one
  // opening with its float is focused by the float (`Floating`).
  useEffect(() => {
    const element = scrollRef.current;
    if (!autoFocus || !element) return;
    const layer = element.closest('[popover]');
    if (!layer?.matches(':popover-open')) return;
    const focused = document.activeElement;
    if (focused && layer.contains(focused) && isEditable(focused)) return;
    element.focus({ preventScroll: true });
    // Once, as it appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tabbing in puts the cursor on the selection (or the first row). When
  // the selection is elsewhere (another column of a board), no row gets
  // the cursor, so one card isn't marked beside the selected one; the
  // arrows start from the first row.
  const handleFocus = useCallback(() => {
    setActive(true);
    if (navigation.focusedIndex >= 0 || keys.length === 0) return;
    const selected = keys.findIndex((key) => selection.has(key));
    if (selected < 0 && selection.size > 0) return;
    navigation.moveTo(Math.max(0, selected), 'move');
  }, [navigation, keys, selection]);

  const mouseDown = (index: number) => (event: MouseEvent) => {
    if (onItemMouseDown?.(items[index], index, event, navigation)) return;
    navigation.onPointerDown(index, event);
  };

  // The cursor shows while the list has focus, unless the selection is all
  // in another list (a board's other column): then only the selection does.
  const selectionHere =
    selection.size === 0 || keys.some((key) => selection.has(key));
  const stateOf = (index: number): VirtualListItemState => ({
    index,
    selected: selection.has(keys[index]),
    focused: active && selectionHere && index === focusedIndex,
    active,
  });

  const rows: VirtualRowSlot[] = virtual.items.map(
    ({ index, key, start, size }) => {
      const item = items[index];
      const aria = getAria?.(item) ?? { role: 'option' as const };
      return {
        key,
        id: `${listId}-${toId(key)}`,
        start,
        height: measure ? undefined : size,
        measureRef: measure ? virtual.measureRef : undefined,
        aria: { ...aria, selected: selection.has(key) },
        onMouseDown: mouseDown(index),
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

  const pinned = getSticky?.(virtual);
  const sticky = pinned
    ? {
        content: renderItem(items[pinned.index], stateOf(pinned.index)),
        offset: pinned.offset,
        // The row's own height, so the pinned copy matches it in the list.
        height: virtual.sizeOf(pinned.index),
        onMouseDown: mouseDown(pinned.index),
      }
    : null;

  return (
    <VirtualListLayout
      scrollRef={scrollRef}
      role={role}
      label={label}
      multiselectable={multiple !== false}
      activeDescendant={
        focusedKey === null ? undefined : `${listId}-${toId(focusedKey)}`
      }
      totalSize={virtual.totalSize}
      rows={rows}
      sticky={sticky}
      inset={inset}
      outerScroll={outerScroll}
      empty={empty}
      onKeyDown={handleKeyDown}
      onFocus={handleFocus}
      onBlur={() => setActive(false)}
      autoFocus={autoFocus}
    />
  );
}
