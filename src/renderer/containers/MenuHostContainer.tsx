import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { bindingKeys, fromAccelerator } from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
import { type MenuRequest, useMenuRequest } from '../hooks/menuHost';
import type { MenuEntry } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import {
  MenuEmpty,
  MenuSurface,
  PaletteHeading,
  PaletteItem,
  PaletteSeparator,
  type FloatingAnchor,
} from '../primitives';

/** A menu's `find` runs once typing pauses this long. */
const FIND_DELAY = 150;
/** How far Page Up / Page Down move. */
const PAGE = 8;
/** Heading sideways while a submenu is open, a row swaps it after this long. */
const HOVER_DELAY = 120;
/** Rows a search shows at most. */
const MAX_FOUND = 50;

type Item = Extract<MenuEntry, { run: () => void }>;
const isItem = (entry: MenuEntry): entry is Item => 'run' in entry;
const enabled = (entry: MenuEntry) => isItem(entry) && entry.enabled !== false;

/** A menu level: the root, or a submenu beside its row. */
interface Level {
  entries: MenuEntry[];
  anchor: FloatingAnchor;
  label: string;
  /** Its row in the level before it (submenus). */
  from?: Item;
  /** Always has its field (people): the placeholder. */
  search?: string;
  find?: (query: string) => Promise<MenuEntry[]>;
  /** Its field takes a value (`MenuEntry.field`): `find` runs at once. */
  value?: boolean;
  /** Opened from the keyboard (→, ↵): its first row starts lit. */
  lit?: boolean;
  /** The root's summary over its rows. */
  banner?: ReactNode;
  /** Wide without one (a submenu of long rows). */
  wide?: boolean;
}

/**
 * The window's menus (`useContextMenu`, `useMenuButton`): the one open, in
 * the top layer. Mount once per window.
 */
export function MenuHostContainer() {
  const request = useMenuRequest();
  return request ? <MenuContainer key={request.id} request={request} /> : null;
}

const headerOf = (entries: MenuEntry[]) =>
  entries.find((entry): entry is { header: string } => 'header' in entry)
    ?.header;

/**
 * One open menu and its open submenus, each beside its row. The chosen entry
 * runs after the whole menu closes and focus is back where it was.
 */
function MenuContainer({ request }: { request: MenuRequest }) {
  const [levels, setLevels] = useState<Level[]>(() => [
    {
      entries: request.entries,
      anchor: request.anchor,
      label: request.options.label ?? headerOf(request.entries) ?? 'Menu',
      search: request.options.field ?? request.options.search,
      value: request.options.field !== undefined,
      find: request.options.find,
      banner: request.options.banner,
    },
  ]);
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

  // Submenus loaded once, for opening and for searches reaching into them.
  const loaded = useRef(new Map<Item, Promise<MenuEntry[]>>());
  const load = (item: Item) => {
    let found = loaded.current.get(item);
    if (!found) {
      found = Promise.resolve(item.submenu?.() ?? []).catch(() => []);
      loaded.current.set(item, found);
    }
    return found;
  };

  // The submenu each level last asked for: one that loads after the pointer
  // moved on (to another row, or out) is dropped, not opened late.
  const wanted = useRef<(Item | undefined)[]>([]);
  const close = (chosen?: () => void) => request.close(chosen);
  const openSub = (depth: number, item: Item, row: Element, lit = false) => {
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
              {
                entries,
                anchor: { element: row, side: true },
                label: item.label,
                from: item,
                search: item.field,
                value: item.field !== undefined,
                find: item.find,
                wide: item.wide,
                lit,
              },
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

  return (
    <>
      {levels.map((level, depth) => (
        <MenuLevel
          key={`${depth}:${level.label}`}
          level={level}
          top={depth === levels.length - 1}
          open={levels[depth + 1]?.from}
          load={load}
          onOpenSub={(item, row, lit) => openSub(depth, item, row, lit)}
          onCloseSubs={() => closeFrom(depth + 1)}
          onBack={depth > 0 ? () => closeFrom(depth) : undefined}
          onRun={(run) => close(run)}
          onDismiss={() => (depth === 0 ? close() : closeFrom(depth))}
        />
      ))}
    </>
  );
}

/** A search result: an entry, with the submenus it's in (`Status › …`). */
interface Found {
  entry: Item;
  /** The submenus it's in, outermost first; empty at this level. */
  path: string;
}

/**
 * Its rows, in their order (with every submenu's rows when searching); a
 * search reaches `depth` submenus down.
 */
async function search(
  entries: MenuEntry[],
  needle: string,
  load: (item: Item) => Promise<MenuEntry[]>,
  path: string[] = [],
  depth = 2,
): Promise<Found[]> {
  const found: Found[] = [];
  for (const entry of entries) {
    if (!isItem(entry)) continue;
    if (entry.label.toLowerCase().includes(needle))
      found.push({ entry, path: path.join(' › ') });
    if (entry.submenu && !entry.sealed && depth > 0) {
      found.push(
        ...(await search(
          await load(entry),
          needle,
          load,
          // An overflow submenu (More recipes) says nothing of where.
          entry.overflow ? path : [...path, entry.label],
          depth - 1,
        )),
      );
    }
  }
  return found;
}

/**
 * One level: its rows drawn as the palette's; the keyboard's (↑ ↓, Home, End,
 * Page Up/Down, ↵ or Space to run, → to open a submenu and ← to leave it, Esc
 * to close, Tab to close all) and the pointer's (hover opens a submenu).
 * Typing filters it: a field appears, and rows come from it and its
 * submenus (`Status › Todo`), or from `find` when it has one.
 */
function MenuLevel({
  level,
  top,
  open,
  load,
  onOpenSub,
  onCloseSubs,
  onBack,
  onRun,
  onDismiss,
}: {
  level: Level;
  /** The level with the keys (the last opened). */
  top: boolean;
  /** Its row whose submenu is open. */
  open?: Item;
  load: (item: Item) => Promise<MenuEntry[]>;
  onOpenSub: (item: Item, row: Element, lit?: boolean) => void;
  onCloseSubs: () => void;
  onBack?: () => void;
  onRun: (run: () => void) => void;
  onDismiss: () => void;
}) {
  const { platform } = usePlatform();
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  // A value (a label) keeps its case; a search doesn't care.
  const needle = level.value ? query.trim() : query.trim().toLowerCase();
  const searching = level.search !== undefined || query !== '';

  // What's typed: `find`'s rows once typing pauses, else this level's and
  // its submenus' rows that match, with their paths.
  const [found, setFound] = useState<{ needle: string; rows: Found[] }>();
  useEffect(() => {
    if (!needle) return;
    let current = true;
    const run = async () => {
      const rows = level.find
        ? (await level.find(needle)).flatMap((entry) =>
            isItem(entry) ? [{ entry, path: '' }] : [],
          )
        : await search(level.entries, needle, load);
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

  // While a search is on its way, the rows shown stay (the last search's,
  // or the menu's own) and the field spins: nothing empties in between.
  const own = level.entries.map((entry) => ({ entry, path: '' }));
  const busy = !!needle && found?.needle !== needle;
  const rows: { entry: MenuEntry; path: string }[] = needle
    ? (found?.rows ?? own)
    : own;
  const first = rows.findIndex((row) => enabled(row.entry));
  // Nothing lit until ↓ / ↑ or the pointer picks a row (a submenu opened
  // from the keyboard starts on its first).
  const [active, setActive] = useState(level.lit ? first : -1);
  const at =
    active < 0
      ? -1
      : enabled(rows[active]?.entry ?? { separator: true })
        ? active
        : first;
  const rowId = (index: number) => `${listId}-${index}`;

  // The top level has the keys: its field when it has one, else its list.
  useLayoutEffect(() => {
    if (top && !searching) listRef.current?.focus({ preventScroll: true });
  }, [top, searching]);

  // The lit row in view, clear of the fades; the first or last row takes
  // the list to its end (its heading, no fade left). A row the pointer
  // lights stays where it is: the menu never scrolls under the pointer.
  const lastRow = rows.findLastIndex((row) => enabled(row.entry));
  const byPointer = useRef(false);
  useEffect(() => {
    const list = listRef.current;
    if (byPointer.current) {
      byPointer.current = false;
      return;
    }
    if (at < 0 || !list) return;
    if (at === first) list.scrollTop = 0;
    else if (at === lastRow) list.scrollTop = list.scrollHeight;
    else
      document.getElementById(rowId(at))?.scrollIntoView({ block: 'nearest' });
  }, [at, first, lastRow]);

  // A row's submenu opens as soon as the pointer is on it, and another
  // row swaps or closes the open one at once, unless the pointer is
  // heading sideways (towards the open submenu, crossing rows on the way):
  // then it waits a moment, and keeps waiting while the pointer moves on.
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heading = useRef(false);
  useEffect(() => {
    let last: { x: number; y: number } | null = null;
    const onMove = (event: MouseEvent) => {
      if (last) {
        const dx = Math.abs(event.clientX - last.x);
        const dy = Math.abs(event.clientY - last.y);
        heading.current = dx > dy;
      }
      last = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('mousemove', onMove, true);
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      clearTimeout(hover.current);
    };
  }, []);
  const onRest = (index: number) => {
    clearTimeout(hover.current);
    const entry = rows[index]?.entry;
    const change = () => {
      if (entry && isItem(entry) && entry.submenu && entry.enabled !== false) {
        const row = document.getElementById(rowId(index));
        if (row) onOpenSub(entry, row);
      } else onCloseSubs();
    };
    if (open && heading.current)
      hover.current = setTimeout(change, HOVER_DELAY);
    else change();
  };

  const step = (from: number, by: number) => {
    for (let index = from + by; index >= 0 && index < rows.length; index += by)
      if (enabled(rows[index].entry)) return index;
    return from;
  };
  const edge = (from: 'start' | 'end') => {
    const order = rows.map((_, index) => index);
    if (from === 'end') order.reverse();
    return order.find((index) => enabled(rows[index].entry)) ?? -1;
  };
  // `lit`: from the keyboard, so the submenu starts on its first row.
  const choose = (index: number, lit = false) => {
    const entry = rows[index]?.entry;
    if (!entry || !isItem(entry) || entry.enabled === false) return;
    if (entry.submenu) {
      const row = document.getElementById(rowId(index));
      if (row) onOpenSub(entry, row, lit);
      return;
    }
    onRun(entry.run);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    const handled = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    const entry = rows[at]?.entry;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      handled();
      // From nothing lit: ↓ the first row, ↑ the last.
      if (at < 0) setActive(edge(key === 'ArrowDown' ? 'start' : 'end'));
      else setActive(step(at, key === 'ArrowDown' ? 1 : -1));
    } else if (key === 'Home' || key === 'End') {
      handled();
      setActive(edge(key === 'Home' ? 'start' : 'end'));
    } else if (key === 'PageDown' || key === 'PageUp') {
      handled();
      let index = at;
      for (let n = 0; n < PAGE; n++)
        index = step(index, key === 'PageDown' ? 1 : -1);
      setActive(index);
    } else if (key === 'Enter' || (key === ' ' && !searching)) {
      handled();
      // A value's rows are a moment behind what's typed: not a stale pick.
      if (!(level.value && busy)) choose(at, true);
    } else if (
      key === 'ArrowRight' &&
      entry &&
      isItem(entry) &&
      entry.submenu &&
      // In a field, → moves the caret unless it's at the end.
      (!searching ||
        (event.target as HTMLInputElement).selectionStart === query.length)
    ) {
      handled();
      choose(at, true);
    } else if (key === 'ArrowLeft' && onBack && (!searching || query === '')) {
      handled();
      onBack();
    } else if (key === 'Escape') {
      handled();
      // A search clears first; then the level closes.
      if (query) setQuery('');
      else if (onBack) onBack();
      else onDismiss();
    } else if (key === 'Tab') {
      handled();
      onRun(() => undefined);
    } else if (
      !searching &&
      key.length === 1 &&
      key !== ' ' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      // Typing starts a search: the field appears with what's typed.
      handled();
      onCloseSubs();
      setQuery(key);
      setActive(0);
    }
  };

  const checks = level.entries.some(
    (entry) => isItem(entry) && entry.checked !== undefined,
  );

  return (
    <MenuSurface
      anchor={level.anchor}
      label={level.label}
      search={
        searching
          ? {
              value: query,
              placeholder: level.search ?? 'Search…',
              busy,
              onChange: (value) => {
                setQuery(value);
                setActive(0);
              },
            }
          : undefined
      }
      listId={listId}
      activeId={at >= 0 ? rowId(at) : undefined}
      listRef={listRef}
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
      banner={needle ? undefined : level.banner}
      wide={!!level.banner || level.wide}
    >
      {rows.length === 0 && (
        <MenuEmpty>
          {!needle
            ? 'Nothing to pick here.'
            : busy
              ? 'Searching…'
              : 'Nothing matches.'}
        </MenuEmpty>
      )}
      {rows.map(({ entry, path }, index) => {
        if ('separator' in entry)
          return index > 0 && index < rows.length - 1 ? (
            <PaletteSeparator key={index} />
          ) : null;
        if ('header' in entry)
          return (
            <PaletteHeading key={index} menu>
              {entry.header}
            </PaletteHeading>
          );
        // Where it lives first, quieter and shortening; what was found whole.
        const label = entry.label;
        return (
          <PaletteItem
            key={index}
            id={rowId(index)}
            menu
            submenu={!!entry.submenu}
            checked={checks && !path ? !!entry.checked : undefined}
            disabled={entry.enabled === false}
            lead={entry.lead}
            issueKey={entry.issueKey}
            label={label}
            match={needle && !level.value ? matchIn(label, needle) : undefined}
            path={path || undefined}
            meta={entry.meta}
            metaMono={entry.metaMono}
            status={entry.status}
            keys={
              entry.accelerator
                ? bindingKeys(fromAccelerator(entry.accelerator), platform)
                : []
            }
            active={index === at || entry === open}
            onPointerMove={() => {
              if (entry.enabled === false) return;
              // The row the menu opened on (already lit) still opens its
              // submenu once the pointer is on it.
              if (index !== at) {
                byPointer.current = true;
                setActive(index);
                onRest(index);
              } else if (entry.submenu && entry !== open) {
                onRest(index);
              }
            }}
            onSelect={() => choose(index)}
          />
        );
      })}
    </MenuSurface>
  );
}
