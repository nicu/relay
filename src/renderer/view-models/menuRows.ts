// A menu as plain data: its levels, its search through them, how the keyboard
// walks its rows and what each row draws.

import { bindingKeys, fromAccelerator } from '../../shared/keymap';
import { matchIn } from '../../shared/text-match';
import type { Platform } from '../../shared/window-frame';
import type { MenuRequest } from '../hooks/menuHost';
import type { MenuEntry, MenuPages } from '../hooks/useContextMenu';
import type { FloatingAnchor } from '../primitives';
import type { ReactNode } from 'react';

/** How far Page Up / Page Down move. */
const PAGE = 8;

export type MenuItem = Extract<MenuEntry, { run: () => void }>;

export const isMenuItem = (entry: MenuEntry): entry is MenuItem =>
  'run' in entry;

const isEnabled = (entry: MenuEntry) =>
  isMenuItem(entry) && entry.enabled !== false;

/** A menu level: the root, or a submenu beside its row. */
export interface MenuLevel {
  entries: MenuEntry[];
  anchor: FloatingAnchor;
  label: string;
  /** Its row in the level before it (submenus). */
  from?: MenuItem;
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
  /** Its rows past `entries`, read in pages (`MenuOptions.pages`). */
  pages?: MenuPages;
}

const headerOf = (entries: MenuEntry[]) =>
  entries.find((entry): entry is { header: string } => 'header' in entry)
    ?.header;

export function rootLevel({
  entries,
  anchor,
  options,
}: MenuRequest): MenuLevel {
  return {
    entries,
    anchor,
    label: options.label ?? headerOf(entries) ?? 'Menu',
    search: options.field ?? options.search,
    value: options.field !== undefined,
    find: options.find,
    banner: options.banner,
    pages: options.pages,
    // Rows drawn as they scroll in: a width that holds.
    wide: !!options.pages,
  };
}

/** A level with a checklist in it: rows with their own toggle. */
export const hasToggles = (level: MenuLevel) =>
  level.entries.some((entry) => isMenuItem(entry) && !!entry.toggle);

/**
 * A menu's levels read again: the root's rows when given (a live menu's),
 * else kept, and each open submenu's from the row of its name one level up
 * (dropped, with what's past it, when that row is gone), keeping where each
 * level is drawn.
 */
export async function relevel(
  levels: readonly MenuLevel[],
  root?: MenuEntry[],
): Promise<MenuLevel[]> {
  if (!levels[0]) return [];
  const next: MenuLevel[] = [
    { ...levels[0], entries: root ?? levels[0].entries },
  ];
  for (const level of levels.slice(1)) {
    const item = next[next.length - 1].entries.find(
      (entry): entry is MenuItem =>
        isMenuItem(entry) &&
        !!entry.submenu &&
        entry.label === level.from?.label,
    );
    if (!item?.submenu) break;
    const entries = await Promise.resolve(item.submenu()).catch(
      () => level.entries,
    );
    next.push({ ...level, from: item, entries });
  }
  return next;
}

export function submenuLevel(
  item: MenuItem,
  entries: MenuEntry[],
  row: Element,
  lit: boolean,
): MenuLevel {
  return {
    entries,
    anchor: { element: row, side: true },
    label: item.label,
    from: item,
    search: item.field,
    value: item.field !== undefined,
    find: item.find,
    wide: item.wide,
    lit,
  };
}

/** A search result: an entry, with the submenus it's in (`Status › …`). */
export interface MenuFound {
  entry: MenuItem;
  /** The submenus it's in, outermost first; empty at this level. */
  path: string;
}

/**
 * The rows matching `needle` (lower case), in their order, with every
 * submenu's; a search reaches `depth` submenus down.
 */
export async function searchMenu(
  entries: MenuEntry[],
  needle: string,
  load: (item: MenuItem) => Promise<MenuEntry[]>,
  path: string[] = [],
  depth = 2,
): Promise<MenuFound[]> {
  const found: MenuFound[] = [];
  for (const entry of entries) {
    if (!isMenuItem(entry)) continue;
    if (entry.label.toLowerCase().includes(needle))
      found.push({ entry, path: path.join(' › ') });
    if (entry.submenu && !entry.sealed && depth > 0) {
      found.push(
        ...(await searchMenu(
          await load(entry),
          needle,
          load,
          // An overflow submenu (More skills) says nothing of where.
          entry.overflow ? path : [...path, entry.label],
          depth - 1,
        )),
      );
    }
  }
  return found;
}

/** A row a level shows: an entry, and where it lives when it was searched. */
export interface MenuRow {
  entry: MenuEntry;
  path: string;
}

export const ownRows = (entries: MenuEntry[]): MenuRow[] =>
  entries.map((entry) => ({ entry, path: '' }));

export const firstEnabled = (rows: MenuRow[]) =>
  rows.findIndex((row) => isEnabled(row.entry));

export const lastEnabled = (rows: MenuRow[]) =>
  rows.findLastIndex((row) => isEnabled(row.entry));

/** The row lit: what was picked, or the first once that can't be. */
export function litRow(rows: MenuRow[], active: number) {
  if (active < 0) return -1;
  const entry = rows[active]?.entry;
  return entry && isEnabled(entry) ? active : firstEnabled(rows);
}

/** The next row that can run; where it was at either end. */
export function stepRow(rows: MenuRow[], from: number, by: 1 | -1) {
  for (let index = from + by; index >= 0 && index < rows.length; index += by)
    if (isEnabled(rows[index].entry)) return index;
  return from;
}

function pageRow(rows: MenuRow[], from: number, by: 1 | -1) {
  let index = from;
  for (let n = 0; n < PAGE; n++) index = stepRow(rows, index, by);
  return index;
}

/** What a key does to a level. */
export type MenuKeyStep =
  | { kind: 'light'; index: number }
  /** Runs the lit row, or opens its submenu on its first row. */
  | { kind: 'choose' }
  /** Space on a row that toggles: toggles it, the menu staying open. */
  | { kind: 'toggle' }
  /** Taken, and nothing happens. */
  | { kind: 'hold' }
  /** ← out of a submenu, or Esc with nothing typed. */
  | { kind: 'back' }
  | { kind: 'clearSearch' }
  /** Esc at the root. */
  | { kind: 'dismiss' }
  /** Tab: the whole menu closes. */
  | { kind: 'closeAll' }
  /** Typing starts a search. */
  | { kind: 'startSearch'; key: string };

export interface MenuKeyPress {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/** Where a level is when a key lands. */
export interface MenuKeyContext {
  rows: MenuRow[];
  /** The row lit, -1 for none. */
  at: number;
  query: string;
  /** Its field shows. */
  searching: boolean;
  /** A value's rows are a moment behind what's typed. */
  stale: boolean;
  /** In a field, → moves the caret unless it's at the end. */
  caretAtEnd: boolean;
  /** It's a submenu, with a level to go back to. */
  nested: boolean;
}

/**
 * The keyboard: ↑ ↓ (stopping at the ends), Home, End, Page Up/Down, ↵ or
 * Space to run (Space on a row that toggles toggles it, staying open), → to
 * open a submenu and ← to leave it, Esc to close, Tab to close all; a
 * letter starts a search. Null leaves the key alone.
 */
export function menuKeyStep(
  event: MenuKeyPress,
  { rows, at, query, searching, stale, caretAtEnd, nested }: MenuKeyContext,
): MenuKeyStep | null {
  const { key } = event;
  const edge = (end: boolean) => ({
    kind: 'light' as const,
    index: end ? lastEnabled(rows) : firstEnabled(rows),
  });
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const by = key === 'ArrowDown' ? 1 : -1;
    // From nothing lit: ↓ the first row, ↑ the last.
    return at < 0
      ? edge(by < 0)
      : { kind: 'light', index: stepRow(rows, at, by) };
  }
  if (key === 'Home' || key === 'End') return edge(key === 'End');
  if (key === 'PageDown' || key === 'PageUp') {
    const by = key === 'PageDown' ? 1 : -1;
    return { kind: 'light', index: pageRow(rows, at, by) };
  }
  const entry = rows[at]?.entry;
  if (key === ' ' && !searching && entry && isMenuItem(entry) && entry.toggle)
    return stale ? { kind: 'hold' } : { kind: 'toggle' };
  if (key === 'Enter' || (key === ' ' && !searching)) {
    // Not a stale pick.
    return stale ? { kind: 'hold' } : { kind: 'choose' };
  }
  if (
    key === 'ArrowRight' &&
    entry &&
    isMenuItem(entry) &&
    entry.submenu &&
    (!searching || caretAtEnd)
  ) {
    return { kind: 'choose' };
  }
  if (key === 'ArrowLeft' && nested && (!searching || query === ''))
    return { kind: 'back' };
  if (key === 'Escape') {
    // A search clears first; then the level closes.
    if (query) return { kind: 'clearSearch' };
    return { kind: nested ? 'back' : 'dismiss' };
  }
  if (key === 'Tab') return { kind: 'closeAll' };
  if (
    !searching &&
    key.length === 1 &&
    key !== ' ' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey
  ) {
    return { kind: 'startSearch', key };
  }
  return null;
}

/** What shows with no rows at all. */
export function menuEmptyText(needle: string, busy: boolean) {
  if (!needle) return 'Nothing to pick here';
  return busy ? 'Searching…' : `Nothing matches “${needle}”`;
}

export interface MenuRowsInput {
  rows: MenuRow[];
  entries: MenuEntry[];
  /** The row lit, -1 for none. */
  at: number;
  /** The row whose submenu is open. */
  open?: MenuItem;
  needle: string;
  /** Rows of a value's field aren't highlighted: it isn't a search. */
  value?: boolean;
  rowId: (index: number) => string;
  platform: Platform;
}

/**
 * A level's rows as drawn. A separator goes at either end, right after a
 * heading, or twice in a row: menus put one between groups and may leave a
 * group empty.
 */
export function menuRowViews({
  rows,
  entries,
  at,
  open,
  needle,
  value,
  rowId,
  platform,
}: MenuRowsInput): MenuRowView[] {
  const checks = entries.some(
    (entry) => isMenuItem(entry) && entry.checked !== undefined,
  );
  // Kept: the last of a run of them, with an item before the run and a row
  // after it.
  const between = (index: number) => {
    const after = rows[index + 1]?.entry;
    if (!after || 'separator' in after) return false;
    let before = index - 1;
    while (before >= 0 && 'separator' in rows[before].entry) before -= 1;
    return before >= 0 && !('header' in rows[before].entry);
  };
  return rows.flatMap(({ entry, path }, index): MenuRowView[] => {
    if ('separator' in entry) {
      return between(index) ? [{ kind: 'separator', index }] : [];
    }
    if ('header' in entry) {
      return [{ kind: 'heading', index, text: entry.header }];
    }
    const { label, accelerator } = entry;
    return [
      {
        kind: 'item',
        index,
        id: rowId(index),
        testId: entry.testId,
        submenu: !!entry.submenu,
        // A row that toggles keeps its box wherever it's found.
        checked:
          checks && (!path || entry.toggle) ? !!entry.checked : undefined,
        toggle: !!entry.toggle,
        disabled: entry.enabled === false,
        lead: entry.lead,
        issueKey: entry.issueKey,
        label,
        match: needle && !value ? matchIn(label, needle) : undefined,
        path: path || undefined,
        meta: entry.meta,
        metaMono: entry.metaMono,
        metaTitle: entry.metaTitle,
        metaYields: entry.metaYields,
        status: entry.status,
        keys: accelerator
          ? bindingKeys(fromAccelerator(accelerator), platform)
          : [],
        active: index === at || entry === open,
      },
    ];
  });
}

/** A menu's row; `index` is its place among the level's rows. */
export type MenuRowView =
  | { kind: 'separator'; index: number }
  | { kind: 'heading'; index: number; text: string }
  | {
      kind: 'item';
      index: number;
      id: string;
      /** A command's row: its test id from the command (`MenuEntry.testId`). */
      testId?: string;
      submenu: boolean;
      checked?: boolean;
      /** Its checkbox toggles on its own (`MenuEntry.toggle`). */
      toggle: boolean;
      disabled: boolean;
      lead?: ReactNode;
      issueKey?: string;
      label: string;
      match?: [number, number];
      /** Where it lives, quieter and shortening; what was found stays whole. */
      path?: string;
      meta?: string;
      metaMono?: boolean;
      metaTitle?: string;
      metaYields?: boolean;
      status?: ReactNode;
      keys: string[];
      active: boolean;
    };
