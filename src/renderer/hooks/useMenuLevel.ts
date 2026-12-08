import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  firstEnabled,
  isMenuItem,
  lastEnabled,
  litRow,
  menuEmptyText,
  menuKeyStep,
  menuRowViews,
  type MenuItem,
  type MenuLevel,
} from '../view-models/menuRows';
import type { MenuEntry } from './useContextMenu';
import { useMenuHover } from './useMenuHover';
import { useMenuSearch } from './useMenuSearch';
import { usePlatform } from './usePlatform';
import { useTokenPx } from './useTokenPx';
import { useVirtualWindow } from './useVirtualWindow';

/** Rows left below the view when a paged menu reads its next page. */
const NEAR_END = 10;

export interface MenuLevelProps {
  level: MenuLevel;
  /** The level with the keys (the last opened). */
  top: boolean;
  /** It follows what it opened from as that moves (`MenuOptions.follow`). */
  follow: boolean;
  /** Its row whose submenu is open. */
  open?: MenuItem;
  load: (item: MenuItem) => Promise<MenuEntry[]>;
  onOpenSub: (item: MenuItem, row: Element, lit?: boolean) => void;
  onCloseSubs: () => void;
  onBack?: () => void;
  onRun: (run: () => void) => void;
  /** A row's toggle ran (a live menu reads its rows again). */
  onToggled?: () => void;
  onDismiss: () => void;
}

/**
 * One level of a menu: what's typed, the row lit, focus and scrolling, and
 * its keys and pointer. Typing filters it: a field appears, and rows come
 * from it and its submenus (`Status › Todo`), or from `find` when it has one.
 */
export function useMenuLevel({
  level,
  top,
  follow,
  open,
  load,
  onOpenSub,
  onCloseSubs,
  onBack,
  onRun,
  onToggled,
  onDismiss,
}: MenuLevelProps) {
  const { platform } = usePlatform();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  // A value (a label) keeps its case; a search doesn't care.
  const needle = level.value ? query.trim() : query.trim().toLowerCase();
  const searching = level.search !== undefined || query !== '';
  const { rows, busy, entries, paging } = useMenuSearch(level, needle, load);
  const first = firstEnabled(rows);
  // Nothing lit until ↓ / ↑ or the pointer picks a row (a submenu opened
  // from the keyboard starts on its first).
  const [active, setActive] = useState(level.lit ? first : -1);
  const at = litRow(rows, active);
  const rowId = (index: number) => `${listId}-${index}`;
  // A row's own toggle: the menu stays open, and its rows come back as the
  // data has them (a live menu reads them again).
  const toggle = (index: number) => {
    const entry = rows[index]?.entry;
    if (!entry || !isMenuItem(entry) || !entry.toggle) return;
    if (entry.enabled === false) return;
    entry.toggle();
    onToggled?.();
  };

  const views = menuRowViews({
    rows,
    entries,
    at,
    open,
    needle,
    value: level.value,
    rowId,
    platform,
  });

  // A paged menu draws only the rows in view, each measured once drawn,
  // and reads its next page as its end comes near.
  const rowHeight = useTokenPx('--row-h');
  const pad = useTokenPx('--menu-pad');
  const virtual = useVirtualWindow({
    scrollRef: listRef,
    keys: views.map((view) => `${view.index}:${view.kind}`),
    estimateSize: () => rowHeight,
    measure: true,
    paddingStart: pad,
    paddingEnd: pad,
  });
  const lastDrawn = virtual.items.at(-1)?.index ?? -1;
  const nearEnd = !!paging && lastDrawn >= views.length - NEAR_END;
  useEffect(() => {
    if (nearEnd) paging?.loadMore();
  }, [nearEnd, paging, views.length]);

  // The top level has the keys: its field when it has one, else its list.
  useLayoutEffect(() => {
    if (top && !searching) listRef.current?.focus({ preventScroll: true });
  }, [top, searching]);

  // The lit row in view, clear of the fades; the first or last row takes
  // the list to its end (its heading, no fade left). A row the pointer
  // lights stays where it is: the menu never scrolls under the pointer.
  const lastRow = lastEnabled(rows);
  const byPointer = useRef(false);
  const reveal = useEffectEvent(() => {
    const list = listRef.current;
    if (byPointer.current) {
      byPointer.current = false;
      return;
    }
    if (at < 0 || !list) return;
    if (at === first) list.scrollTop = 0;
    else if (at === lastRow && !paging?.more)
      list.scrollTop = list.scrollHeight;
    else if (paging)
      virtual.scrollIntoView(views.findIndex((view) => view.index === at));
    else
      document.getElementById(rowId(at))?.scrollIntoView({ block: 'nearest' });
  });
  useEffect(() => reveal(), [at, first, lastRow]);

  // A row's submenu opens as soon as the pointer is on it, and another row
  // swaps or closes the open one (`useMenuHover` says when: not while the
  // pointer heads for the open one across other rows). The open submenu is
  // the menu panel drawn after this level's.
  const whenResting = useMenuHover(() => {
    const own = listRef.current?.closest('[data-float-panel]');
    if (!open || !own) return undefined;
    const panels = [...document.querySelectorAll('[data-float-panel]')];
    return panels[panels.indexOf(own) + 1]?.getBoundingClientRect();
  });
  const onRest = (index: number) =>
    whenResting(() => {
      const entry = rows[index]?.entry;
      if (
        entry &&
        isMenuItem(entry) &&
        entry.submenu &&
        entry.enabled !== false
      ) {
        const row = document.getElementById(rowId(index));
        if (row) onOpenSub(entry, row);
      } else onCloseSubs();
    });

  // `lit`: from the keyboard, so the submenu starts on its first row.
  const choose = (index: number, lit = false) => {
    const entry = rows[index]?.entry;
    if (!entry || !isMenuItem(entry) || entry.enabled === false) return;
    if (entry.submenu) {
      const row = document.getElementById(rowId(index));
      if (row) onOpenSub(entry, row, lit);
      return;
    }
    onRun(entry.run);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = menuKeyStep(event, {
      rows,
      at,
      query,
      searching,
      stale: !!level.value && busy,
      caretAtEnd:
        (event.target as HTMLInputElement).selectionStart === query.length,
      nested: !!onBack,
    });
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    switch (step.kind) {
      case 'light':
        setActive(step.index);
        break;
      case 'choose':
        choose(at, true);
        break;
      case 'toggle':
        toggle(at);
        break;
      case 'back':
        onBack?.();
        break;
      case 'clearSearch':
        setQuery('');
        break;
      case 'dismiss':
        onDismiss();
        break;
      case 'closeAll':
        onRun(() => undefined);
        break;
      case 'startSearch':
        // The field appears with what's typed.
        onCloseSubs();
        setQuery(step.key);
        setActive(0);
        break;
    }
  };

  const onRowPointerMove = (index: number) => {
    const entry = rows[index]?.entry;
    if (!entry || !isMenuItem(entry) || entry.enabled === false) return;
    // The row the menu opened on (already lit) still opens its submenu once
    // the pointer is on it.
    if (index !== at) {
      byPointer.current = true;
      setActive(index);
      onRest(index);
    } else if (entry.submenu && entry !== open) {
      onRest(index);
    }
  };

  return {
    anchor: level.anchor,
    follow,
    label: level.label,
    search: searching
      ? {
          value: query,
          placeholder: level.search ?? 'Search…',
          busy,
          onChange: (value: string) => {
            setQuery(value);
            setActive(0);
          },
        }
      : undefined,
    listId,
    activeId: at >= 0 ? rowId(at) : undefined,
    listRef,
    onKeyDown,
    onDismiss,
    banner: needle ? undefined : level.banner,
    wide: !!level.banner || !!level.wide,
    empty: rows.length === 0 ? menuEmptyText(needle, busy) : undefined,
    rows: views,
    virtual: paging
      ? {
          items: virtual.items,
          totalSize: virtual.totalSize,
          offsetOf: virtual.offsetOf,
          measureRef: virtual.measureRef,
          loading: paging.loading,
        }
      : undefined,
    onRowPointerMove,
    onRowSelect: (index: number) => choose(index),
    onRowToggle: toggle,
  };
}
