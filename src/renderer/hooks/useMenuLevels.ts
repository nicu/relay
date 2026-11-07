import { useEffect, useRef, useState } from 'react';
import {
  hasToggles,
  relevel,
  rootLevel,
  submenuLevel,
  type MenuItem,
  type MenuLevel,
} from '../view-models/menuRows';
import { onDataChange } from '../data/client';
import type { MenuRequest } from './menuHost';
import type { MenuEntry } from './useContextMenu';
import { onStoreChange, useStore } from './useStore';

/**
 * One open menu's levels: the root and its open submenus, each beside its
 * row. Submenus load once, for opening and for searches reaching into them.
 */
export function useMenuLevels(request: MenuRequest) {
  const [levels, setLevels] = useState<MenuLevel[]>(() => [rootLevel(request)]);
  // A live menu's rows again when the outbox moves on (a change landed, or
  // was refused); the first value is the one it opened with.
  const outbox = useStore('outbox');
  const seenOutbox = useRef(outbox);
  useEffect(() => {
    const reload = request.options.reload;
    if (!reload || seenOutbox.current === outbox) return;
    seenOutbox.current = outbox;
    let current = true;
    void reload().then((entries) => {
      if (!current || !entries) return;
      setLevels((levels) =>
        levels[0] ? [{ ...levels[0], entries }, ...levels.slice(1)] : levels,
      );
    });
    return () => {
      current = false;
    };
  }, [outbox, request.options.reload]);

  const loaded = useRef(new Map<MenuItem, Promise<MenuEntry[]>>());

  // A menu with a checklist in it (rows with a `toggle`), or a live one
  // (`MenuOptions.live`), reads its rows again whenever a store or the data
  // changes, and after a toggle (a window's own state, which neither
  // announces): a live root from `live`, each open submenu from its row of
  // the same name, so a box always shows the data as it is. After React has
  // drawn the change, so the rows' builders read it too.
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const live = request.options.live;
  const checklist = levels.some(hasToggles);
  const toggled = useRef<() => void>(() => {});
  useEffect(() => {
    if (!live && !checklist) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reread = async () => {
      const before = levelsRef.current;
      const next = await relevel(before, live ? await live() : undefined);
      if (!current) return;
      // A submenu opened or closed meanwhile: read again from that.
      if (levelsRef.current !== before) {
        timer = setTimeout(() => void reread(), 0);
        return;
      }
      loaded.current.clear();
      setLevels(next);
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void reread(), 0);
    };
    toggled.current = soon;
    const stopStores = onStoreChange(soon);
    const stopData = onDataChange(soon);
    return () => {
      current = false;
      clearTimeout(timer);
      toggled.current = () => {};
      stopStores();
      stopData();
    };
  }, [live, checklist]);
  const load = (item: MenuItem) => {
    let found = loaded.current.get(item);
    if (!found) {
      found = Promise.resolve(item.submenu?.() ?? []).catch(() => []);
      loaded.current.set(item, found);
    }
    return found;
  };

  // The submenu each level last asked for: one that loads after the pointer
  // moved on (to another row, or out) is dropped, not opened late.
  const wanted = useRef<(MenuItem | undefined)[]>([]);
  const openSub = (
    depth: number,
    item: MenuItem,
    row: Element,
    lit = false,
  ) => {
    if (levels[depth + 1]?.from === item) return;
    wanted.current = wanted.current.slice(0, depth + 1);
    wanted.current[depth + 1] = item;
    void load(item).then((entries) =>
      setLevels((current) =>
        wanted.current[depth + 1] === item &&
        current.length > depth &&
        current[depth]
          ? [
              ...current.slice(0, depth + 1),
              submenuLevel(item, entries, row, lit),
            ]
          : current,
      ),
    );
  };
  const closeFrom = (depth: number) => {
    wanted.current = wanted.current.slice(0, depth);
    setLevels((current) =>
      current.length > depth ? current.slice(0, depth) : current,
    );
  };

  /** After a row's toggle ran: a live menu reads its rows again. */
  const onToggled = () => toggled.current();

  return { levels, load, openSub, closeFrom, onToggled };
}
