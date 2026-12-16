import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { CommandId } from '../../shared/commands';
import { isMenuKey, menuAnchor } from '../primitives/menuAnchor';
import { closeMenu, lastPointer, requestMenu } from './menuHost';

/**
 * A menu entry with what it does; `header` and `separator` entries do nothing.
 * `checked` draws a checkmark slot (options and toggles). Rows draw like the
 * command palette's: a `lead` (a status, a face, a priority dot), an issue
 * key, a quiet `meta`, and the shortcut (`accelerator`, Electron's syntax).
 */
export type MenuEntry =
  | {
      label: string;
      /**
       * A command's row: `commandTestId('menu-item', id)` (`commandEntry`),
       * so its id names the action, not its words. Else from the label.
       */
      testId?: string;
      /**
       * The command the row runs (`commandEntry`) and its params: a menu
       * leaves it out while its module is off (`entriesOn`).
       */
      command?: CommandId;
      commandParams?: unknown;
      accelerator?: string;
      enabled?: boolean;
      checked?: boolean;
      lead?: ReactNode;
      issueKey?: string;
      meta?: string;
      /** `meta` in mono: rows of the same shape line up (a commit's time and sha). */
      metaMono?: boolean;
      /** `meta`'s tooltip, when it says more than `meta` (a route's whole walk). */
      metaTitle?: string;
      /**
       * The label stays whole and `meta` shortens instead (a route's row:
       * the status is what's picked, `via …` only explains it).
       */
      metaYields?: boolean;
      /**
       * Drawn right after the label, before the check and `meta` (a chat's
       * state in History: `ChatStatePresenter`).
       */
      status?: ReactNode;
      /**
       * Its own menu, opened beside it (hover, → or ↵); loaded when it
       * opens, or when a search reaches into it. `run` then does nothing.
       */
      submenu?: () => Promise<MenuEntry[]> | MenuEntry[];
      /** A submenu's search beyond its rows (people in Jira). */
      find?: (query: string) => Promise<MenuEntry[]>;
      /**
       * Its submenu opens on a field (this placeholder) for a value to set,
       * not a search: what's typed goes to `find` at once (points, a date).
       */
      field?: string;
      /** Its submenu as wide as a menu with a summary (long rows: commits). */
      wide?: boolean;
      /**
       * An overflow submenu (More skills): a search through it leaves its
       * name out of what it finds's path, which says only where things are.
       */
      overflow?: boolean;
      /** A search from above stops at this row (a big submenu of its own). */
      sealed?: boolean;
      /**
       * A checked row's toggle, for picking several (a filter's values): a
       * checkbox in front runs it, as Space does, and the menu stays open;
       * the row itself (a click, ↵) runs `run` and closes, as Linear's are.
       * Its box changes when the data does: open such a menu `live`.
       */
      toggle?: () => void;
      run: () => void;
    }
  | { separator: true }
  | { header: string };

/**
 * A menu's rows read in pages, after its entries: the first `limit` for
 * what's typed, and whether more follow. As the list nears its end, it reads
 * again with `size` more (the newest N, so rows that moved meanwhile never
 * repeat or go missing). Typing reads them for the words, in place of the
 * entries. Its rows are virtual: only those in view are drawn.
 */
export interface MenuPages {
  read: (
    query: string,
    limit: number,
  ) => Promise<{ entries: MenuEntry[]; more: boolean }>;
  /** Rows a read adds. */
  size: number;
}

/** How a menu opens beyond its entries. */
export interface MenuOptions {
  /** A field over the rows that filters them (long lists): its placeholder. */
  search?: string;
  /** A field over the rows for a value to set (`MenuEntry.field`): its placeholder. */
  field?: string;
  /**
   * The rows for what's typed in the field, in place of filtering the
   * entries (people from Jira); the entries show while it's empty.
   */
  find?: (query: string) => Promise<MenuEntry[]>;
  /** Rows read in pages as the list scrolls (`MenuPages`: every chat). */
  pages?: MenuPages;
  /**
   * Its rows again, while it's open, whenever the changes waiting for Jira
   * move on (the status menu: "Waiting for Jira…", then the real moves).
   */
  reload?: () => Promise<MenuEntry[] | null>;
  /** What assistive tech calls it; the first header, else "Menu". */
  label?: string;
  /** Drawn over its rows (a draft's summary over its signals). */
  banner?: ReactNode;
  /**
   * It and its submenus follow the element they opened from wherever it
   * moves while open (`Floating`'s `follow`). Without it a menu stays where
   * it opened, so what's under the pointer stays put.
   */
  follow?: boolean;
  /**
   * Its rows read from the app's state as it is now: while it's open, any
   * store change reads them again, and its open submenus' (their `submenu`
   * must read current state too), so it never shows other than the data (a
   * filter's values toggled from inside it). A menu with a checklist reads
   * its open submenus again even without it.
   */
  live?: () => MenuEntry[] | Promise<MenuEntry[]>;
}

/**
 * Any menu filters as you type: a field appears and finds rows in it and in
 * its submenus (`Status › Todo`).
 *
 * Opens a menu in the window's top layer (`MenuHostContainer`) and runs the
 * chosen entry once it has closed. `at` is in window coordinates (`top`:
 * where it ends when it opens upwards, `caretAnchor`), or the element to
 * drop it from; omit it to open at the pointer. Resolves when
 * it closes.
 */
export function useContextMenu() {
  return useCallback(
    (
      entries: MenuEntry[],
      at?: { x: number; y: number; top?: number } | Element,
      options?: MenuOptions,
    ) =>
      requestMenu(
        entries,
        at instanceof Element ? { element: at } : (at ?? lastPointer()),
        options,
      ),
    [],
  );
}

/**
 * A menu's rows as the latest render builds them, for `MenuOptions.live`:
 * open the menu with `rows()` and `{ live: rows }`, and a box toggled in it
 * shows as the data now is.
 */
export function useLiveRows<A extends unknown[]>(
  build: (...args: A) => MenuEntry[],
) {
  const latest = useRef(build);
  latest.current = build;
  return useCallback((...args: A) => latest.current(...args), []);
}

/**
 * A button that drops a menu under itself: put `buttonRef` on the button,
 * call `show(entries)` from its click, and draw it pressed while `open`.
 */
export function useMenuButton<T extends HTMLElement = HTMLButtonElement>() {
  const openMenu = useContextMenu();
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const buttonRef = useRef<T>(null);
  const show = useCallback(
    (entries: MenuEntry[], options?: MenuOptions) => {
      // A second click on the button closes its menu, as a native one does.
      if (openRef.current) {
        closeMenu();
        return Promise.resolve();
      }
      const element = buttonRef.current;
      openRef.current = true;
      setOpen(true);
      return openMenu(entries, element ?? undefined, options).finally(() => {
        openRef.current = false;
        setOpen(false);
      });
    },
    [openMenu],
  );
  return { open, buttonRef, show };
}

export { isMenuKey, menuAnchor };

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
