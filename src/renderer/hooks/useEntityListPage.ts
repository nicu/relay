import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { CommandId, PlainCommandId } from '../../shared/commands';
import { ENTITY_LIST_KEYS, viewCommandForKeyPress } from '../../shared/keymap';
import { nextAfterAll } from '../../shared/list-page';
import type { VirtualListHandle } from './useVirtualList';
import { useCommandEntry } from './useCommandEntry';
import { useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { LIST_PAGE_CURSORS, type ListPageId } from './listPageCursors';
import { usePaletteContext, type PaletteSelection } from './usePaletteContext';
import { usePlatform } from './usePlatform';

/** A delete command's params: its kind, when it acts for one. */
const kindOf = (remove: { kind?: string }) =>
  (remove.kind ? { kind: remove.kind } : undefined) as never;

/** A row key's handler: the item under the list's cursor. */
export type EntityRowKeys<T> = Partial<Record<CommandId, (target: T) => void>>;

export interface EntityListPageOptions<T, R> {
  /** Which page: its cursor, kept for the next launch (`app.place.lists`). */
  page: ListPageId;
  /** Every item the cursor may be on. */
  all: readonly T[];
  /** The items the list shows, in its order (after its filter). */
  shown: readonly T[];
  /** The list's rows, when they aren't `shown` (the Rules page's headings). */
  rows?: readonly R[];
  /** A row's item; none for a heading. */
  itemOf?: (row: R) => T | undefined;
  idOf: (item: T) => string;
  /** The read's status: the cursor settles once it's `ready`. */
  status: string;
  /** Several may be selected (⇧ or ⌘ click, ⇧↑↓, ⌘A): Errors, Captures. */
  multiple?: boolean;
  /** ↵ or a double-click on a row; none: its editor takes focus. */
  activate?: (target: T) => void;
  /**
   * The page's row keys (`ENTITY_LIST_KEYS`, through the keymap), each on
   * the row under the cursor.
   */
  keys?: EntityRowKeys<T>;
  /** ⌘K's selection: the open item and the selected ones. */
  palette: (current: T, picked: readonly T[]) => PaletteSelection;
  /** A row menu's heading. */
  header: (target: T) => string;
  /**
   * A row menu's entries, after its heading: commands on the open item,
   * which the row becomes as the menu opens (`useCommandEntry`).
   */
  menu: (target: T) => MenuEntry[];
  /** Deleting, an undo step (no confirming): the page's delete command. */
  remove?: {
    command: PlainCommandId;
    /** The kind its command acts for (`automation.delete`'s `rule`). */
    kind?: string;
    run: (targets: readonly T[]) => void;
    /** Whether it may go (a built-in rule can't); default yes. */
    can?: (target: T) => boolean;
    /** The several-selected menu's row: `Delete 3 Errors`. */
    many?: (count: number) => string;
  };
}

/**
 * A list page of things shown in the right panel (Rules, Skills, Playbooks,
 * Errors, Captures; docs/ui-structure.md › List pages): its cursor (the
 * open item, `LIST_PAGE_CURSORS`), its selection, the row keys (through the
 * keymap: Esc, the page's own), the row menu (commands, by name), ⌘K's
 * selection, delete as an undo step that moves the cursor on, and the first
 * row opened on arrival. `EntityListContainer` draws it.
 */
export function useEntityListPage<T, R = T>({
  page,
  all,
  shown,
  rows = shown as unknown as readonly R[],
  itemOf = (row) => row as unknown as T,
  idOf,
  status,
  multiple = false,
  activate,
  keys = {},
  palette,
  header,
  menu,
  remove,
}: EntityListPageOptions<T, R>) {
  const { platform, keymap } = usePlatform();
  const entry = useCommandEntry();
  const openMenu = useContextMenu();
  const store = LIST_PAGE_CURSORS[page];
  const cursor = store.use();
  const select = store.select;
  const listRef = useRef<VirtualListHandle>(null);
  const pendingNew = useRef<string | null>(null);
  const revealed = useRef(false);

  const openId = cursor.current;
  const current = all.find((item) => idOf(item) === openId) ?? null;
  const rowIndex = (id: string | null) =>
    rows.findIndex((row) => {
      const item = itemOf(row);
      return !!item && idOf(item) === id;
    });

  // The cursor: the first shown row on arrival (and once the open one has
  // gone); a new item, once listed, brought into view; the one kept from
  // the last launch brought into view once. In a layout effect, so the
  // panel never draws "No … selected" while the list has rows.
  const follow = useEffectEvent(() => {
    const known = all.some((item) => idOf(item) === cursor.current);
    if (known && pendingNew.current === cursor.current) {
      pendingNew.current = null;
      const index = rowIndex(cursor.current);
      if (index >= 0) listRef.current?.moveTo(index, 'select');
    }
    if (shown.length === 0 || status !== 'ready') return;
    if (cursor.current && pendingNew.current === cursor.current) return;
    if (!cursor.current || !known) {
      select(idOf(shown[0]));
      return;
    }
    if (!revealed.current) {
      revealed.current = true;
      const index = rowIndex(cursor.current);
      const reveal = () => listRef.current?.reveal(index);
      if (index >= 0) requestAnimationFrame(reveal);
    }
  });
  useLayoutEffect(() => follow(), [openId, all, shown, status]);

  // The selection: the open item is among it; several selected keep it
  // while it's one of them.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() =>
    cursor.current ? new Set([cursor.current]) : new Set(),
  );
  useEffect(() => {
    if (!openId) return;
    setTicked((now) => (now.has(openId) ? now : new Set([openId])));
  }, [openId]);
  const selection: ReadonlySet<string> = multiple
    ? ticked
    : cursor.current
      ? new Set([cursor.current])
      : new Set<string>();
  /** The open item alone. */
  const collapse = () =>
    setTicked(cursor.current ? new Set([cursor.current]) : new Set());
  const onSelectionChange = (next: ReadonlySet<string>) => {
    // Nothing left (the list's own Esc): back to the open one alone.
    if (next.size === 0) {
      collapse();
      return;
    }
    if (multiple) setTicked(next);
    const keep = cursor.current && next.has(cursor.current);
    if (!keep) select([...next][next.size - 1]);
  };
  /** The selected items still listed, else the open one. */
  const picked = useMemo(() => {
    const listed = multiple ? all.filter((item) => ticked.has(idOf(item))) : [];
    return listed.length > 0 ? listed : current ? [current] : [];
  }, [all, ticked, current, multiple, idOf]);

  usePaletteContext(current ? palette(current, picked) : null);

  // ── Deleting ─────────────────────────────────────────────────────────
  const may = (target: T) => !remove?.can || remove.can(target);
  /** Deletes them (an undo step), the cursor on the row after the last. */
  const deleteItems = (targets: readonly T[]) => {
    const going = targets.filter(may);
    if (!remove || going.length === 0) return;
    const next = nextAfterAll(shown, idOf, new Set(going.map(idOf)));
    remove.run(going);
    setTicked(new Set());
    select(next ? idOf(next) : null);
  };
  useCommandHandler(
    remove?.command ?? 'automation.delete',
    () => deleteItems(picked),
    !!remove && picked.some(may),
    false,
    remove?.kind,
  );

  // ── The row menu ─────────────────────────────────────────────────────
  const onItemContextMenu = (row: R, at?: { x: number; y: number }) => {
    const target = itemOf(row);
    if (!target) return;
    // On one of several selected: the menu is for all of them.
    const many = picked.length > 1 && picked.includes(target) ? picked : null;
    if (many && remove) {
      void openMenu(
        [
          { header: `${many.length} selected` },
          {
            ...entry(remove.command, kindOf(remove), {
              label: remove.many?.(many.length) ?? `Delete ${many.length}`,
            }),
            enabled: many.some(may),
          },
        ],
        at,
      );
      return;
    }
    // The row becomes the open one, so the menu's commands act on it.
    setTicked(new Set([idOf(target)]));
    select(idOf(target));
    const entries = menu(target);
    const deleting: MenuEntry[] = remove
      ? [
          { separator: true },
          { ...entry(remove.command, kindOf(remove)), enabled: may(target) },
        ]
      : [];
    void openMenu([{ header: header(target) }, ...entries, ...deleting], at);
  };

  // ── Keys ─────────────────────────────────────────────────────────────
  const ownKeys = ENTITY_LIST_KEYS.filter(
    (id) => id === 'list.clearSelection' || keys[id],
  );
  /** The page's row keys on the row under the cursor; true when taken. */
  const onKeyDown = (event: KeyboardEvent, focusedIndex: number) => {
    const id = viewCommandForKeyPress(event, platform, ownKeys, keymap);
    if (!id) return false;
    if (id === 'list.clearSelection') {
      // Esc: the selection back to the open item. With nothing else
      // selected the key goes on to what's under the list.
      if (selection.size > 1) {
        event.preventDefault();
        collapse();
      }
      return true;
    }
    const row = rows[focusedIndex];
    const target = row === undefined ? undefined : itemOf(row);
    const run = keys[id];
    if (!target || !run) return false;
    event.preventDefault();
    run(target);
    return true;
  };

  const onActivate = (ids: string[]) => {
    const target = all.find((item) => idOf(item) === ids[0]);
    if (!target) return;
    if (activate) activate(target);
    else select(idOf(target), true);
  };

  return {
    /** The open item. */
    current,
    /** The selected items, else the open one. */
    picked,
    openId: cursor.current,
    focusEditor: cursor.focusEditor,
    select,
    /** An item made here: open before the list has it, then brought into view. */
    markNew: (id: string) => {
      pendingNew.current = id;
    },
    deleteItems,
    /** What the list takes (`EntityListContainer`). */
    list: {
      handleRef: listRef,
      rows,
      multiple,
      selection,
      onSelectionChange,
      onActivate,
      onItemContextMenu,
      onKeyDown,
      isSelectable: (row: R) => itemOf(row) !== undefined,
    },
  };
}

export type EntityListPage<T, R = T> = ReturnType<
  typeof useEntityListPage<T, R>
>;
