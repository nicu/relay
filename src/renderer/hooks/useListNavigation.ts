import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { isModPress } from '../../shared/keymap';
import {
  activatedKeys,
  findByTyping,
  rowInDirection,
  selectableBetween,
  selectionAfterMove,
  type SelectMode,
  type Typeahead,
} from '../../shared/list-selection';
import type { Platform } from '../../shared/window-frame';

export type { SelectMode };

export interface ListNavigationOptions {
  /** Every row's key, in display order. */
  keys: readonly string[];
  /** Rows such as group headers take focus but never join the selection. */
  isSelectable: (index: number) => boolean;
  /** Text for type-to-find. */
  getLabel?: (index: number) => string;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  /** Enter or double-click, with the selected keys in display order. */
  onActivate?: (keys: string[]) => void;
  multiple?: boolean;
  /** Rows that fit in the viewport, for Page Up / Page Down. */
  pageSize: () => number;
  platform: Platform;
  /** Arrow keys step over rows that can't be selected (group headers). */
  skipUnselectable?: boolean;
  /**
   * Plain arrows move the cursor only, keeping a picked set (items ticked
   * for a bulk action) instead of replacing it.
   */
  stickySelection?: boolean;
}

export interface ListNavigation {
  focusedKey: string | null;
  focusedIndex: number;
  /** Moves the focus to a row, changing the selection per `mode`. */
  moveTo: (index: number, mode: SelectMode) => void;
  onKeyDown: (event: KeyboardEvent) => boolean;
  onPointerDown: (index: number, event: MouseEvent) => void;
  onDoubleClick: (index: number) => void;
}

/**
 * Desktop list behaviour, the way Finder and Explorer do it: a focus cursor
 * separate from the selection, an anchor for range selection, and the
 * platform's keyboard and mouse conventions.
 *
 *   ↑ ↓ Home End PgUp PgDn   move and select (⌘↑ ⌘↓ jump to the ends on macOS)
 *   Shift + any of those     extend from the anchor
 *   Ctrl + arrows            move the focus only (Windows, Linux)
 *   Ctrl+Space / Mod+click   toggle a row       Mod+A  select all
 *   Shift+click              select a range     Esc    clear the selection
 *   Enter / double-click     activate           typing finds a row by label
 */
export function useListNavigation({
  keys,
  isSelectable,
  getLabel,
  selection,
  onSelectionChange,
  onActivate,
  multiple = true,
  pageSize,
  platform,
  skipUnselectable = false,
  stickySelection = false,
}: ListNavigationOptions): ListNavigation {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const typeahead = useRef<Typeahead>({ text: '', at: 0 });

  const focusedIndex = focusedKey === null ? -1 : keys.indexOf(focusedKey);
  const isMac = platform === 'macos';

  const moveTo = useCallback(
    (index: number, mode: SelectMode) => {
      if (index < 0 || index >= keys.length) return;
      setFocusedKey(keys[index]);
      const moved = selectionAfterMove({
        index,
        mode,
        keys,
        isSelectable,
        selection,
        multiple,
        anchor: anchor.current,
        focusedIndex,
      });
      if (!moved) return;
      anchor.current = moved.anchor;
      onSelectionChange(moved.selection);
    },
    [keys, isSelectable, multiple, selection, onSelectionChange, focusedIndex],
  );

  const activate = useCallback(
    (index: number) => {
      if (!onActivate || index < 0) return;
      const chosen = activatedKeys(keys, index, selection, isSelectable);
      if (chosen.length > 0) onActivate(chosen);
    },
    [keys, selection, isSelectable, onActivate],
  );

  const find = useCallback(
    (char: string) => {
      if (!getLabel || keys.length === 0) return -1;
      const found = findByTyping(
        typeahead.current,
        char,
        Date.now(),
        keys.length,
        focusedIndex,
        getLabel,
      );
      typeahead.current = found.typeahead;
      return found.index;
    },
    [getLabel, keys.length, focusedIndex],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      const last = keys.length - 1;
      if (last < 0) return false;
      const mod = isModPress(event, platform);
      const mode: SelectMode = event.shiftKey
        ? 'extend'
        : (mod && !isMac) || stickySelection
          ? 'move'
          : 'select';
      const current = focusedIndex;
      const go = (index: number, how: SelectMode = mode) => {
        event.preventDefault();
        moveTo(Math.max(0, Math.min(last, index)), how);
        return true;
      };

      const step = (from: number, direction: 1 | -1) =>
        rowInDirection(from, direction, last, skipUnselectable, isSelectable);
      const first = step(-1, 1);
      const final = step(last + 1, -1);
      switch (event.key) {
        case 'ArrowDown':
          if (isMac && event.metaKey) return go(final);
          return go(current < 0 ? first : step(current, 1));
        case 'ArrowUp':
          if (isMac && event.metaKey) return go(first);
          return go(current < 0 ? first : step(current, -1));
        case 'Home':
          return go(first);
        case 'End':
          return go(final);
        case 'PageDown':
          return go(current < 0 ? 0 : current + Math.max(1, pageSize() - 1));
        case 'PageUp':
          return go(current < 0 ? 0 : current - Math.max(1, pageSize() - 1));
        case ' ':
          if (current < 0) return go(0);
          return go(current, mod || event.ctrlKey ? 'toggle' : 'select');
        case 'Enter':
          // ⌥↵ chords are the app's shortcuts, not the row's.
          if (event.altKey) return false;
          event.preventDefault();
          activate(current);
          return true;
        case 'Escape':
          if (selection.size === 0) return false;
          event.preventDefault();
          onSelectionChange(new Set());
          return true;
      }

      if (mod && !event.altKey && !event.shiftKey && event.key === 'a') {
        event.preventDefault();
        if (multiple) {
          onSelectionChange(
            new Set(selectableBetween(keys, isSelectable, 0, last)),
          );
        }
        return true;
      }

      const printable =
        event.key.length === 1 &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey;
      if (printable && getLabel) {
        const index = find(event.key.toLowerCase());
        event.preventDefault();
        if (index >= 0) moveTo(index, 'select');
        return true;
      }
      return false;
    },
    [
      keys,
      isMac,
      platform,
      focusedIndex,
      moveTo,
      pageSize,
      activate,
      selection.size,
      onSelectionChange,
      multiple,
      getLabel,
      find,
      skipUnselectable,
      stickySelection,
      isSelectable,
    ],
  );

  const onPointerDown = useCallback(
    (index: number, event: MouseEvent) => {
      // Secondary click (or Ctrl+click on macOS) keeps a selection it lands in,
      // so a context menu can act on all of it.
      const secondary = event.button === 2 || (isMac && event.ctrlKey);
      if (secondary) {
        if (!selection.has(keys[index])) moveTo(index, 'select');
        else setFocusedKey(keys[index]);
        return;
      }
      if (event.button !== 0) return;
      const mod = isModPress(event, platform);
      // A press inside a selection of several keeps it, so a drag takes all
      // of it (a board's cards); a click without a drag picks this one alone.
      if (
        !mod &&
        !event.shiftKey &&
        selection.size > 1 &&
        selection.has(keys[index])
      ) {
        setFocusedKey(keys[index]);
        const row = event.currentTarget as Node | null;
        const done = () => {
          window.removeEventListener('mouseup', click);
          window.removeEventListener('dragstart', done, true);
        };
        // Released on the same row: a click.
        const click = (up: globalThis.MouseEvent) => {
          done();
          if (row?.contains(up.target as Node)) moveTo(index, 'select');
        };
        window.addEventListener('mouseup', click);
        window.addEventListener('dragstart', done, true);
        return;
      }
      if (event.shiftKey) moveTo(index, mod ? 'extendAdd' : 'extend');
      else moveTo(index, mod ? 'toggle' : 'select');
    },
    [isMac, platform, selection, keys, moveTo],
  );

  const onDoubleClick = useCallback(
    (index: number) => activate(index),
    [activate],
  );

  return {
    focusedKey: focusedIndex < 0 ? null : focusedKey,
    focusedIndex,
    moveTo,
    onKeyDown,
    onPointerDown,
    onDoubleClick,
  };
}
