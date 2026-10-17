import { useSyncExternalStore } from 'react';
import { holdFocus, type FloatingAnchor } from '../primitives';
import type { MenuEntry, MenuOptions } from './useContextMenu';

/** The menu open in this window, waiting for a pick or a dismissal. */
export interface MenuRequest {
  id: number;
  entries: MenuEntry[];
  anchor: FloatingAnchor;
  options: MenuOptions;
  /**
   * Closes it, gives focus back to where it was, then runs the chosen entry
   * when there's one.
   */
  close: (chosen?: () => void) => void;
}

let current: MenuRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/**
 * Opens a menu (one at a time: a new one closes the open one). Resolves
 * once it has closed and the chosen entry, if any, has run.
 */
export function requestMenu(
  entries: MenuEntry[],
  anchor: FloatingAnchor,
  options: MenuOptions = {},
): Promise<void> {
  current?.close();
  const returnFocus = holdFocus();
  return new Promise((resolve) => {
    const request: MenuRequest = {
      id: nextId++,
      entries,
      anchor,
      options,
      close: (chosen) => {
        if (current !== request) return;
        current = null;
        emit();
        returnFocus();
        chosen?.();
        resolve();
      },
    };
    current = request;
    emit();
  });
}

/** Closes the open menu, if any, choosing nothing. */
export function closeMenu() {
  current?.close();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The open menu, for the window's `MenuHostContainer`. */
export function useMenuRequest() {
  return useSyncExternalStore(subscribe, () => current);
}

// Where the pointer last pressed: a menu opened without a place opens there,
// as a native context menu does.
let pointer = { x: 0, y: 0 };
if (typeof window !== 'undefined') {
  const track = (event: MouseEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
  };
  window.addEventListener('pointerdown', track, true);
  window.addEventListener('contextmenu', track, true);
}

export const lastPointer = () => pointer;

/**
 * Where a menu a command opens goes: under the button that has focus (the
 * label chip or Details row just clicked, or tabbed to), else at the pointer.
 */
export function menuOrigin(): Element | { x: number; y: number } {
  const focused = document.activeElement;
  return focused instanceof HTMLElement &&
    focused.matches('button, [role="button"]')
    ? focused
    : pointer;
}
