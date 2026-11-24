import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
} from 'react';
import {
  cursorOnFocus,
  selectionIsHere,
  sidewaysScrollBy,
  virtualRowId,
} from '../lib/virtualList';
import { useFindSource } from './useFindSource';
import { isEditable } from './useKeymap';
import {
  useListNavigation,
  type ListNavigation,
  type SelectMode,
} from './useListNavigation';
import { usePlatform } from './usePlatform';
import { useVirtualWindow } from './useVirtualWindow';

export interface VirtualListItemState {
  index: number;
  selected: boolean;
  /** The keyboard cursor is on this row and the list has focus. */
  focused: boolean;
  /** The list has keyboard focus (selection shows at full strength). */
  active: boolean;
}

/** Imperative access for parents that coordinate several lists (a board). */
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

/** Scrolls the nearest sideways scroller (a board) so `element` is in view. */
function revealSideways(element: HTMLElement) {
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (box.scrollWidth <= box.clientWidth) continue;
    const overflow = getComputedStyle(box).overflowX;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    box.scrollLeft += sidewaysScrollBy(
      box.getBoundingClientRect(),
      element.getBoundingClientRect(),
    );
    return;
  }
}

export interface VirtualListOptions<T> {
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
  /**
   * An item's text as drawn, for find in page (⌘F): with it, the list is a
   * find source, searched from data, rows out of sight included
   * (`useFindSource`). Without, only its rows in the DOM are searched.
   */
  findText?: (item: T) => string;
  /** Arrow keys skip unselectable rows (group headers). */
  skipUnselectable?: boolean;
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
  /** Runs before the built-in keys; return true when handled. */
  onKeyDown?: (event: KeyboardEvent, navigation: ListNavigation) => boolean;
  /** Runs before the built-in click handling; return true when handled. */
  onItemMouseDown?: (
    item: T,
    index: number,
    event: MouseEvent,
    navigation: ListNavigation,
  ) => boolean;
  /**
   * Height kept clear at the top when scrolling the cursor into view: one
   * for every row, or each row's own (a tree row's pinned parents).
   */
  stickyInset?: number | ((index: number) => number);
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
  /**
   * A cursor-only list (a rail section's): the pointer moves the cursor, as
   * in a menu, and it shows while the pointer is over the list too. So the
   * row under the pointer and the cursor are one highlight, never two.
   */
  pointerMovesCursor?: boolean;
  handleRef?: Ref<VirtualListHandle>;
}

/**
 * A virtual list's behaviour: the window of rows, the cursor and selection,
 * keeping the cursor in view, focus, keys and the parent's handle. The
 * container draws what it returns.
 */
export function useVirtualList<T>({
  items,
  getKey,
  estimateSize,
  measure,
  gap,
  paddingStart,
  paddingEnd,
  isSelectable,
  getLabel,
  findText,
  skipUnselectable,
  stickySelection,
  onItemContextMenu,
  selection,
  onSelectionChange,
  onActivate,
  multiple,
  onKeyDown,
  onItemMouseDown,
  stickyInset = 0,
  autoFocus,
  outerScroll,
  followEnd,
  pointerMovesCursor,
  handleRef,
}: VirtualListOptions<T>) {
  const { platform } = usePlatform();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [pointerIn, setPointerIn] = useState(false);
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
    stickySelection,
    pageSize: () => {
      const rowSize = virtual.sizeOf(Math.max(0, navigation.focusedIndex)) || 1;
      return Math.floor(virtual.viewportSize / rowSize);
    },
  });

  const insetOf = useCallback(
    (index: number) =>
      typeof stickyInset === 'number' ? stickyInset : stickyInset(index),
    [stickyInset],
  );

  useFindSource({
    element: scrollRef,
    items,
    getKey,
    findText,
    rowOf: (key) => document.getElementById(virtualRowId(listId, key)),
    // Into view without moving the cursor: the find bar keeps focus.
    reveal: (index) => virtual.scrollIntoView(index, insetOf(index), 'start'),
  });

  // Keep the cursor visible whenever it moves (`reveal` has scrolled already).
  const { focusedKey, focusedIndex } = navigation;
  const revealing = useRef(false);
  const revealCursor = useEffectEvent(() => {
    if (revealing.current) {
      revealing.current = false;
      return;
    }
    if (focusedIndex >= 0)
      virtual.scrollIntoView(focusedIndex, insetOf(focusedIndex));
  });
  // Only on cursor moves, not when data refreshes shift the rows.
  useEffect(() => revealCursor(), [focusedKey]);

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
        virtual.scrollIntoView(index, insetOf(index), 'start');
      },
      scrollToEnd: () => virtual.scrollToEnd(),
    }),
    [navigation, virtual, keys, insetOf],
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
      const row = document.getElementById(virtualRowId(listId, keys[index]));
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
    // oxlint-disable-next-line react/exhaustive-deps -- once, as the list appears: a later autoFocus change mustn't steal focus
  }, []);

  // A press inside the list (a row, a switch on it) focuses it too: the
  // pointer puts the cursor, so focus mustn't move it (and scroll away
  // from what's being clicked).
  const pressing = useRef(false);
  /** The list's mousedown, captured before any row or control stops it. */
  const handlePress = () => {
    pressing.current = true;
    // Focus follows the press at once; reset if it never comes.
    setTimeout(() => (pressing.current = false), 0);
  };

  // Tabbing in puts the cursor on the selection (or the first row). When
  // there's none here, the arrows start from the first row.
  const handleFocus = useCallback(() => {
    setActive(true);
    if (pressing.current) {
      pressing.current = false;
      return;
    }
    if (navigation.focusedIndex >= 0) return;
    const index = cursorOnFocus(keys, selection);
    if (index !== null) navigation.moveTo(index, 'move');
  }, [navigation, keys, selection]);

  // The pointer moves the cursor (`pointerMovesCursor`), without scrolling:
  // the row is already in view.
  const pointerMove = (index: number) => {
    if (!pointerMovesCursor) return;
    setPointerIn(true);
    if (index === navigation.focusedIndex) return;
    if (isSelectable && !isSelectable(items[index])) return;
    revealing.current = true;
    navigation.moveTo(index, 'move');
  };
  const pointerLeave = () => setPointerIn(false);

  const mouseDown = (index: number) => (event: MouseEvent) => {
    if (onItemMouseDown?.(items[index], index, event, navigation)) return;
    navigation.onPointerDown(index, event);
  };

  // The cursor shows while the list has focus, unless the selection is all
  // in another list (a board's other column): then only the selection does.
  const selectionHere = selectionIsHere(keys, selection);
  const stateOf = (index: number): VirtualListItemState => ({
    index,
    selected: selection.has(keys[index]),
    focused: (active || pointerIn) && selectionHere && index === focusedIndex,
    active,
  });

  return {
    scrollRef,
    findSource: !!findText,
    listId,
    virtual,
    navigation,
    handleKeyDown,
    handleFocus,
    handlePress,
    handleBlur: () => setActive(false),
    mouseDown,
    pointerMove,
    pointerLeave,
    stateOf,
  };
}
