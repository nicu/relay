import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { isModPress } from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';

/**
 * How moving to a row affects the selection:
 * - `select`: select only that row (plain click, arrows).
 * - `toggle`: add or remove that row (Mod+click, Ctrl+Space).
 * - `extend`: select the range from the anchor (Shift+click, Shift+arrows).
 * - `extendAdd`: add that range to the selection (Mod+Shift+click).
 * - `move`: move the focus only (Ctrl+arrows on Windows and Linux).
 */
export type SelectMode = 'select' | 'toggle' | 'extend' | 'extendAdd' | 'move';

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
  /** J / K move down / up, like arrows (lists without type-to-find). */
  vimKeys?: boolean;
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

const TYPEAHEAD_RESET = 800;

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
  vimKeys = false,
  stickySelection = false,
}: ListNavigationOptions): ListNavigation {
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const typeahead = useRef({ text: '', at: 0 });

  const focusedIndex = focusedKey === null ? -1 : keys.indexOf(focusedKey);
  const isMac = platform === 'macos';

  const selectableBetween = useCallback(
    (from: number, to: number) => {
      const range: string[] = [];
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        if (isSelectable(i)) range.push(keys[i]);
      }
      return range;
    },
    [keys, isSelectable],
  );

  const moveTo = useCallback(
    (index: number, mode: SelectMode) => {
      if (index < 0 || index >= keys.length) return;
      const key = keys[index];
      setFocusedKey(key);
      if (mode === 'move' || !isSelectable(index)) return;

      if (!multiple || mode === 'select') {
        anchor.current = key;
        onSelectionChange(new Set([key]));
        return;
      }
      if (mode === 'toggle') {
        anchor.current = key;
        const next = new Set(selection);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        onSelectionChange(next);
        return;
      }
      // extend / extendAdd: from the anchor (or the focus, or here) to here.
      let from = anchor.current === null ? -1 : keys.indexOf(anchor.current);
      if (from < 0) {
        from = focusedIndex >= 0 ? focusedIndex : index;
        anchor.current = keys[from];
      }
      const range = selectableBetween(from, index);
      onSelectionChange(
        mode === 'extendAdd'
          ? new Set([...selection, ...range])
          : new Set(range),
      );
    },
    [
      keys,
      isSelectable,
      multiple,
      selection,
      onSelectionChange,
      focusedIndex,
      selectableBetween,
    ],
  );

  const activate = useCallback(
    (index: number) => {
      if (!onActivate || index < 0) return;
      const key = keys[index];
      const chosen = selection.has(key)
        ? keys.filter((k) => selection.has(k))
        : isSelectable(index)
          ? [key]
          : [];
      if (chosen.length > 0) onActivate(chosen);
    },
    [keys, selection, isSelectable, onActivate],
  );

  const find = useCallback(
    (char: string) => {
      if (!getLabel || keys.length === 0) return -1;
      const now = Date.now();
      const state = typeahead.current;
      const fresh = now - state.at > TYPEAHEAD_RESET;
      state.text = fresh ? char : state.text + char;
      state.at = now;
      // Repeating one letter cycles through the rows starting with it.
      const cycling = [...state.text].every((c) => c === char);
      const needle = cycling ? char : state.text;
      const begin =
        focusedIndex < 0 ? 0 : cycling ? focusedIndex + 1 : focusedIndex;
      for (let step = 0; step < keys.length; step++) {
        const index = (begin + step) % keys.length;
        if (getLabel(index).toLowerCase().startsWith(needle)) return index;
      }
      return -1;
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

      // The next row in a direction, over unselectable rows when asked to.
      const step = (from: number, direction: 1 | -1) => {
        let index = from + direction;
        while (
          skipUnselectable &&
          index >= 0 &&
          index <= last &&
          !isSelectable(index)
        )
          index += direction;
        return index < 0 || index > last ? from : index;
      };
      const first = step(-1, 1);
      const final = step(last + 1, -1);
      const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
      const key =
        vimKeys && plain && (event.key === 'j' || event.key === 'J')
          ? 'ArrowDown'
          : vimKeys && plain && (event.key === 'k' || event.key === 'K')
            ? 'ArrowUp'
            : event.key;

      switch (key) {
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
        if (multiple) onSelectionChange(new Set(selectableBetween(0, last)));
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
      keys.length,
      isMac,
      platform,
      focusedIndex,
      moveTo,
      pageSize,
      activate,
      selection.size,
      onSelectionChange,
      multiple,
      selectableBetween,
      getLabel,
      find,
      skipUnselectable,
      vimKeys,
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
