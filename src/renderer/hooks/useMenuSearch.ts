import { useEffect, useState } from 'react';
import {
  isMenuItem,
  ownRows,
  searchMenu,
  type MenuFound,
  type MenuItem,
  type MenuLevel,
  type MenuRow,
} from '../view-models/menuRows';
import type { MenuEntry } from './useContextMenu';
import { useMenuPages } from './useMenuPages';

/** A menu's `find` runs once typing pauses this long. */
const FIND_DELAY = 150;
/** Rows a search shows at most. */
const MAX_FOUND = 50;

/**
 * A level's rows for what's typed: `find`'s once typing pauses, else its and
 * its submenus' rows that match, with their paths. While a search is on its
 * way, the rows shown stay (the last search's, or the menu's own) and `busy`
 * spins the field: nothing empties in between. A level read in pages
 * (`MenuOptions.pages`) shows its entries then its pages, or what typing
 * reads; `paging` says whether more follow and reads them.
 */
export function useMenuSearch(
  level: MenuLevel,
  needle: string,
  load: (item: MenuItem) => Promise<MenuEntry[]>,
): {
  rows: MenuRow[];
  busy: boolean;
  /** The level's own entries now (with its pages'), for their check column. */
  entries: MenuEntry[];
  paging?: { more: boolean; loading: boolean; loadMore: () => void };
} {
  const paged = useMenuPages(level.pages, needle);
  const [found, setFound] = useState<{ needle: string; rows: MenuFound[] }>();
  useEffect(() => {
    if (!needle || level.pages) return;
    let current = true;
    const run = async () => {
      const rows = level.find
        ? (await level.find(needle)).flatMap((entry) =>
            isMenuItem(entry) ? [{ entry, path: '' }] : [],
          )
        : await searchMenu(level.entries, needle, load);
      if (current) setFound({ needle, rows: rows.slice(0, MAX_FOUND) });
    };
    const timer = setTimeout(
      () => void run().catch(() => current && setFound({ needle, rows: [] })),
      level.find && !level.value ? FIND_DELAY : 0,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [needle, level, load]);

  if (level.pages) {
    const entries = needle
      ? paged.entries
      : [...level.entries, ...paged.entries];
    return {
      rows: ownRows(entries),
      busy: !!needle && paged.busy,
      entries,
      paging: {
        more: paged.more,
        loading: paged.loading,
        loadMore: paged.loadMore,
      },
    };
  }
  const own = ownRows(level.entries);
  return {
    rows: needle ? (found?.rows ?? own) : own,
    busy: !!needle && found?.needle !== needle,
    entries: level.entries,
  };
}
