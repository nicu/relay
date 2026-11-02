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

/** A menu's `find` runs once typing pauses this long. */
const FIND_DELAY = 150;
/** Rows a search shows at most. */
const MAX_FOUND = 50;

/**
 * A level's rows for what's typed: `find`'s once typing pauses, else its and
 * its submenus' rows that match, with their paths. While a search is on its
 * way, the rows shown stay (the last search's, or the menu's own) and `busy`
 * spins the field: nothing empties in between.
 */
export function useMenuSearch(
  level: MenuLevel,
  needle: string,
  load: (item: MenuItem) => Promise<MenuEntry[]>,
): { rows: MenuRow[]; busy: boolean } {
  const [found, setFound] = useState<{ needle: string; rows: MenuFound[] }>();
  useEffect(() => {
    if (!needle) return;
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

  const own = ownRows(level.entries);
  return {
    rows: needle ? (found?.rows ?? own) : own,
    busy: !!needle && found?.needle !== needle,
  };
}
