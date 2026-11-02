import { describe, expect, it } from 'vitest';
import type { MenuEntry } from '../../hooks/useContextMenu';
import {
  firstEnabled,
  isMenuItem,
  lastEnabled,
  litRow,
  menuEmptyText,
  menuKeyStep,
  menuRowViews,
  ownRows,
  rootLevel,
  searchMenu,
  stepRow,
  submenuLevel,
  type MenuItem,
  type MenuKeyContext,
} from '../menuRows';

const item = (label: string, overrides: Partial<MenuItem> = {}): MenuItem => ({
  label,
  run: () => undefined,
  ...overrides,
});

const rows = ownRows([
  { header: 'Move' },
  item('One'),
  { separator: true },
  item('Two', { enabled: false }),
  item('Three'),
]);

const load = async (entry: MenuItem) => (await entry.submenu?.()) ?? [];

const press = (key: string, modifiers = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...modifiers,
});

const context = (overrides: Partial<MenuKeyContext> = {}): MenuKeyContext => ({
  rows,
  at: 1,
  query: '',
  searching: false,
  stale: false,
  caretAtEnd: false,
  nested: false,
  ...overrides,
});

describe('levels', () => {
  const request = {
    id: 1,
    entries: [{ header: 'Status' }, item('To do')],
    anchor: { x: 0, y: 0 },
    options: {},
    close: () => undefined,
  };

  it('labels a menu by its option, else its first header', () => {
    expect(rootLevel(request).label).toBe('Status');
    expect(rootLevel({ ...request, options: { label: 'Named' } }).label).toBe(
      'Named',
    );
    expect(rootLevel({ ...request, entries: [] }).label).toBe('Menu');
  });

  it('treats a field for a value as a value level', () => {
    const level = rootLevel({ ...request, options: { field: 'Points' } });
    expect(level).toMatchObject({ search: 'Points', value: true });
  });

  it('opens a submenu beside its row', () => {
    const row = document.createElement('div');
    const from = item('Status', { wide: true, field: 'Value' });
    expect(submenuLevel(from, [], row, true)).toMatchObject({
      label: 'Status',
      from,
      anchor: { element: row, side: true },
      search: 'Value',
      value: true,
      wide: true,
      lit: true,
    });
  });
});

describe('searchMenu', () => {
  const todo = item('To Do');
  const status = item('Status', { submenu: () => [todo, item('Done')] });

  it('finds rows in submenus, saying where they live', async () => {
    expect(await searchMenu([status], 'to do', load)).toEqual([
      { entry: todo, path: 'Status' },
    ]);
  });

  it('finds a submenu’s own row by its label', async () => {
    expect(await searchMenu([status], 'status', load)).toEqual([
      { entry: status, path: '' },
    ]);
  });

  it('leaves an overflow submenu out of the path', async () => {
    const more = item('More', { overflow: true, submenu: () => [todo] });
    const ask = item('Ask', { submenu: () => [more] });
    expect(await searchMenu([ask], 'to do', load)).toEqual([
      { entry: todo, path: 'Ask' },
    ]);
  });

  it('stops at a sealed row, though it’s found itself', async () => {
    const sealed = item('Link to issue', {
      sealed: true,
      submenu: () => [todo],
    });
    expect(await searchMenu([sealed], 'to do', load)).toEqual([]);
    expect(await searchMenu([sealed], 'link', load)).toEqual([
      { entry: sealed, path: '' },
    ]);
  });

  it('reaches only so deep', async () => {
    const deep = (label: string, inner: MenuEntry[]) =>
      item(label, { submenu: () => inner });
    const tree = [deep('a', [deep('b', [deep('c', [todo])])])];
    expect(await searchMenu(tree, 'to do', load)).toEqual([]);
  });
});

describe('walking rows', () => {
  it('skips what can’t run', () => {
    expect(firstEnabled(rows)).toBe(1);
    expect(lastEnabled(rows)).toBe(4);
    expect(stepRow(rows, 1, 1)).toBe(4);
    expect(stepRow(rows, 4, -1)).toBe(1);
  });

  it('stops at the ends', () => {
    expect(stepRow(rows, 4, 1)).toBe(4);
    expect(stepRow(rows, 1, -1)).toBe(1);
  });

  it('falls back to the first row when the lit one has gone', () => {
    expect(litRow(rows, -1)).toBe(-1);
    expect(litRow(rows, 4)).toBe(4);
    expect(litRow(rows, 3)).toBe(1);
    expect(litRow(rows, 40)).toBe(1);
  });
});

describe('menuKeyStep', () => {
  it('moves with the arrows, from nothing lit to the ends', () => {
    expect(menuKeyStep(press('ArrowDown'), context())).toEqual({
      kind: 'light',
      index: 4,
    });
    expect(menuKeyStep(press('ArrowDown'), context({ at: -1 }))).toEqual({
      kind: 'light',
      index: 1,
    });
    expect(menuKeyStep(press('ArrowUp'), context({ at: -1 }))).toEqual({
      kind: 'light',
      index: 4,
    });
  });

  it('goes to the ends with Home, End and the page keys', () => {
    expect(menuKeyStep(press('End'), context())).toEqual({
      kind: 'light',
      index: 4,
    });
    expect(menuKeyStep(press('Home'), context({ at: 4 }))).toEqual({
      kind: 'light',
      index: 1,
    });
    expect(menuKeyStep(press('PageDown'), context())).toEqual({
      kind: 'light',
      index: 4,
    });
  });

  it('runs with ↵ or Space, but Space types in a field', () => {
    expect(menuKeyStep(press('Enter'), context())).toEqual({ kind: 'choose' });
    expect(menuKeyStep(press(' '), context())).toEqual({ kind: 'choose' });
    expect(menuKeyStep(press(' '), context({ searching: true }))).toBeNull();
  });

  it('never picks a value’s stale row', () => {
    expect(menuKeyStep(press('Enter'), context({ stale: true }))).toEqual({
      kind: 'hold',
    });
  });

  it('→ opens a submenu; in a field, only from the end of the text', () => {
    const open = ownRows([item('Status', { submenu: () => [] })]);
    const at = { rows: open, at: 0 };
    expect(menuKeyStep(press('ArrowRight'), context(at))).toEqual({
      kind: 'choose',
    });
    expect(
      menuKeyStep(press('ArrowRight'), context({ ...at, searching: true })),
    ).toBeNull();
    expect(
      menuKeyStep(
        press('ArrowRight'),
        context({ ...at, searching: true, caretAtEnd: true }),
      ),
    ).toEqual({ kind: 'choose' });
  });

  it('← leaves a submenu', () => {
    expect(menuKeyStep(press('ArrowLeft'), context({ nested: true }))).toEqual({
      kind: 'back',
    });
    expect(menuKeyStep(press('ArrowLeft'), context())).toBeNull();
    expect(
      menuKeyStep(
        press('ArrowLeft'),
        context({ nested: true, searching: true, query: 'a' }),
      ),
    ).toBeNull();
  });

  it('Esc clears a search, then closes the level', () => {
    expect(menuKeyStep(press('Escape'), context({ query: 'a' }))).toEqual({
      kind: 'clearSearch',
    });
    expect(menuKeyStep(press('Escape'), context({ nested: true }))).toEqual({
      kind: 'back',
    });
    expect(menuKeyStep(press('Escape'), context())).toEqual({
      kind: 'dismiss',
    });
  });

  it('Tab closes everything', () => {
    expect(menuKeyStep(press('Tab'), context())).toEqual({ kind: 'closeAll' });
  });

  it('a letter starts a search, unless it’s a shortcut', () => {
    expect(menuKeyStep(press('t'), context())).toEqual({
      kind: 'startSearch',
      key: 't',
    });
    expect(menuKeyStep(press('t', { metaKey: true }), context())).toBeNull();
    expect(menuKeyStep(press('t'), context({ searching: true }))).toBeNull();
  });
});

describe('menuEmptyText', () => {
  it('says what’s going on', () => {
    expect(menuEmptyText('', false)).toBe('Nothing to pick here.');
    expect(menuEmptyText('a', true)).toBe('Searching…');
    expect(menuEmptyText('a', false)).toBe('Nothing matches.');
  });
});

describe('menuRowViews', () => {
  const input = {
    entries: [] as MenuEntry[],
    at: -1,
    needle: '',
    rowId: (index: number) => `row-${index}`,
    platform: 'macos' as const,
  };

  it('drops a separator at either end, keeping each row’s place', () => {
    const views = menuRowViews({
      ...input,
      rows: ownRows([
        { separator: true },
        item('One'),
        { separator: true },
        item('Two'),
        { separator: true },
      ]),
    });
    expect(views.map((view) => [view.kind, view.index])).toEqual([
      ['item', 1],
      ['separator', 2],
      ['item', 3],
    ]);
  });

  it('lines the checks up: every row keeps the place in a menu that checks', () => {
    const entries = [item('On', { checked: true }), item('Off')];
    const views = menuRowViews({ ...input, entries, rows: ownRows(entries) });
    expect(views).toMatchObject([{ checked: true }, { checked: false }]);
  });

  it('draws no check on what a search found elsewhere', () => {
    const entry = item('On', { checked: true });
    const views = menuRowViews({
      ...input,
      entries: [entry],
      rows: [{ entry, path: 'Status' }],
    });
    expect(views).toMatchObject([{ checked: undefined, path: 'Status' }]);
  });

  it('marks the lit row and the one with its submenu open', () => {
    const open = item('Status');
    const entries = [open, item('Other'), item('Lit')];
    const views = menuRowViews({
      ...input,
      entries,
      rows: ownRows(entries),
      open,
      at: 2,
    });
    expect(views).toMatchObject([
      { active: true },
      { active: false },
      { active: true },
    ]);
  });

  it('highlights a search but not a value', () => {
    const entries = [item('Status')];
    const rows = ownRows(entries);
    const searched = { ...input, entries, rows, needle: 'tat' };
    expect(menuRowViews(searched)).toMatchObject([{ match: [1, 4] }]);
    expect(menuRowViews({ ...searched, value: true })).toMatchObject([
      { match: undefined },
    ]);
  });

  it('shows the shortcut as key caps', () => {
    const entries = [item('Copy', { accelerator: 'CmdOrCtrl+K' })];
    const views = menuRowViews({ ...input, entries, rows: ownRows(entries) });
    expect(views).toMatchObject([{ keys: ['⌘', 'K'] }]);
  });
});

describe('isMenuItem', () => {
  it('tells rows that run from the rest', () => {
    expect(isMenuItem(item('Row'))).toBe(true);
    expect(isMenuItem({ separator: true })).toBe(false);
  });
});
