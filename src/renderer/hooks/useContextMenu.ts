import { useCallback } from 'react';
import type { ContextMenuItem } from '../../shared/commands';
import { runCommand } from './useCommands';

/** A menu entry with what it does; `header` and `separator` entries do nothing. */
export type MenuEntry =
  | { label: string; accelerator?: string; enabled?: boolean; run: () => void }
  | { separator: true }
  | { header: string };

/**
 * Opens a native context menu (via the `app.showContextMenu` command) and runs
 * the chosen entry. `at` is in window coordinates; omit it to open at the pointer.
 */
export function useContextMenu() {
  return useCallback(
    async (entries: MenuEntry[], at?: { x: number; y: number }) => {
      const runs = new Map<string, () => void>();
      const items: ContextMenuItem[] = entries.map((entry, index) => {
        if ('separator' in entry) return { type: 'separator' };
        if ('header' in entry) return { type: 'header', label: entry.header };
        const id = String(index);
        runs.set(id, entry.run);
        return {
          id,
          label: entry.label,
          accelerator: entry.accelerator,
          enabled: entry.enabled,
        };
      });
      const chosen = await runCommand('app.showContextMenu', {
        items,
        x: at?.x,
        y: at?.y,
      });
      if (chosen) runs.get(chosen)?.();
    },
    [],
  );
}

/** Right-click, the Menu key and ⇧F10 open the same menu; the keyboard opens it under the element. */
export function menuTriggers(open: (at?: { x: number; y: number }) => void) {
  return {
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => {
      event.preventDefault();
      event.stopPropagation();
      open();
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => {
      menuKeyDown(open)(event);
    },
  };
}

/** Whether a key press asks for the focused element's menu (Menu key or ⇧F10). */
export function isMenuKey(event: { key: string; shiftKey: boolean }) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}

/** Where a keyboard-opened menu goes: under the element's left edge. */
export function menuAnchor(element: Element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + 4 };
}

/**
 * A keydown handler that opens `open` under the element on the Menu key or
 * ⇧F10, for elements whose right-click is wired elsewhere (or that already
 * have an `onKeyDown`): it returns true when it handled the key, so callers
 * can chain it — `onKeyDown={(e) => menuKeyDown(open)(e) || other(e)}`.
 */
export function menuKeyDown(open: (at: { x: number; y: number }) => void) {
  return (event: React.KeyboardEvent<HTMLElement>) => {
    if (!isMenuKey(event)) return false;
    event.preventDefault();
    event.stopPropagation();
    open(menuAnchor(event.currentTarget));
    return true;
  };
}
