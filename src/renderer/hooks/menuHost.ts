import { commandOn } from '../../shared/modules';
import { entriesOn } from '../view-models/commandEntry';
import { createLocalStore, useLocalStore } from './localStore';
import { readStore } from './useStore';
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

const open = createLocalStore<MenuRequest | null>(null);
let nextId = 1;
// While `captureMenu` presses something: where the menu it opens goes.
let capturing: { entries: MenuEntry[]; options: MenuOptions }[] | null = null;

/**
 * The rows a press would open as a menu, without opening it (a header's ⋯
 * shows a folded View as a submenu of its own); null when it opens none,
 * or one whose rows come from a field or are read in pages (History),
 * which a submenu can't hold. The press must open its menu at once, as a
 * menu button's click does.
 */
export function captureMenu(press: () => void): MenuEntry[] | null {
  const caught: { entries: MenuEntry[]; options: MenuOptions }[] = [];
  capturing = caught;
  try {
    press();
  } finally {
    capturing = null;
  }
  const menu = caught[0];
  if (!menu) return null;
  const { pages, find, field } = menu.options;
  return pages || find || field ? null : menu.entries;
}

/**
 * Opens a menu (one at a time: a new one closes the open one). Resolves
 * once it has closed and the chosen entry, if any, has run. A command's row
 * whose module is off (Settings › Features) isn't in it.
 */
export function requestMenu(
  entries: MenuEntry[],
  anchor: FloatingAnchor,
  options: MenuOptions = {},
): Promise<void> {
  if (capturing) {
    capturing.push({
      entries: entriesOn(entries, (id, params) =>
        commandOn(readStore('app.preferences').modules, id, params),
      ),
      options,
    });
    return Promise.resolve();
  }
  open.get()?.close();
  const returnFocus = holdFocus();
  return new Promise((resolve) => {
    const request: MenuRequest = {
      id: nextId++,
      entries: entriesOn(entries, (id, params) =>
        commandOn(readStore('app.preferences').modules, id, params),
      ),
      anchor,
      options,
      close: (chosen) => {
        if (open.get() !== request) return;
        open.set(null);
        returnFocus();
        chosen?.();
        resolve();
      },
    };
    open.set(request);
  });
}

/** Closes the open menu, if any, choosing nothing. */
export function closeMenu() {
  open.get()?.close();
}

/** The open menu, for the window's `MenuHostContainer`. */
export function useMenuRequest() {
  return useLocalStore(open);
}

// Where the pointer last pressed: a menu opened without a place opens there,
// as a native context menu does. Until it presses, and after a key since,
// the keyboard is what opened it (⌘K, a shortcut).
let pointer = { x: 0, y: 0 };
let fromKeys = true;
if (typeof window !== 'undefined') {
  const track = (event: MouseEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    fromKeys = false;
  };
  window.addEventListener('pointerdown', track, true);
  window.addEventListener('contextmenu', track, true);
  window.addEventListener('keydown', () => void (fromKeys = true), true);
}

export const lastPointer = () => pointer;

/**
 * Where a menu a command opens goes: under the button that has focus (the
 * label chip or Details row just clicked, or tabbed to); else, opened from
 * the keyboard (⌘K, a shortcut): under the row of `issueKey` when the page
 * shows one (S on a selected row), else under the sidebar's search, where
 * ⌘K is, or with the sidebar folded, at the top of the window's middle
 * (never its corner, under the window buttons); else at the pointer.
 */
export function menuOrigin(
  issueKey?: string,
): Element | { x: number; y: number } {
  const focused = document.activeElement;
  if (
    focused instanceof HTMLElement &&
    focused.matches('button, [role="button"]')
  ) {
    return focused;
  }
  if (!fromKeys) return pointer;
  const row = issueKey ? shownRow(issueKey) : null;
  if (row) return row;
  const search = document.querySelector('[data-testid="sidebar-search"]');
  if (search && search.getClientRects().length > 0) return search;
  return { x: window.innerWidth / 2, y: window.innerHeight / 5 };
}

/** The page's row (or card) of an issue, the selected one first; null when none is drawn. */
function shownRow(issueKey: string): Element | null {
  const rows = [
    ...document.querySelectorAll(
      `main [data-issue-key="${CSS.escape(issueKey)}"]`,
    ),
  ].filter((row) => row.getClientRects().length > 0);
  return (
    rows.find((row) => row.closest('[aria-selected="true"]')) ?? rows[0] ?? null
  );
}
