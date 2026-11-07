import { useEffect, useRef, useState } from 'react';
import {
  relevel,
  rootLevel,
  submenuLevel,
  type MenuItem,
  type MenuLevel,
} from '../view-models/menuRows';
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

  // A live menu (`MenuOptions.live`) reads its rows again whenever a store
  // changes, and each open submenu's from its row of the same name, so a
  // toggle made in it shows as the data has it. After React has drawn the
  // change, so the rows' builders read it too.
  const levelsRef = useRef(levels);
  levelsRef.current = levels;
  const live = request.options.live;
  useEffect(() => {
    if (!live) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reread = async () => {
      const before = levelsRef.current;
      const next = await relevel(before, live());
      if (!current) return;
      // A submenu opened or closed meanwhile: read again from that.
      if (levelsRef.current !== before) {
        timer = setTimeout(() => void reread(), 0);
        return;
      }
      loaded.current.clear();
      setLevels(next);
    };
    const stop = onStoreChange(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void reread(), 0);
    });
    return () => {
      current = false;
      clearTimeout(timer);
      stop();
    };
  }, [live]);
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

  return { levels, load, openSub, closeFrom };
}
