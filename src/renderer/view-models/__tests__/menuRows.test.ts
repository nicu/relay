import { describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../hooks/useContextMenu';
import {
  hasToggles,
  menuKeyStep,
  menuRowViews,
  ownRows,
  relevel,
  rootLevel,
  submenuLevel,
  type MenuItem,
} from '../menuRows';

const press = (key: string) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
});

const entries: MenuEntry[] = [
  { label: 'Bug', checked: true, toggle: vi.fn(), run: vi.fn() },
  { label: 'Feature', checked: false, toggle: vi.fn(), run: vi.fn() },
  { separator: true },
  { label: 'Any', checked: false, run: vi.fn() },
];
const rows = ownRows(entries);
const at = (index: number) => ({
  rows,
  at: index,
  query: '',
  searching: false,
  stale: false,
  caretAtEnd: true,
  nested: true,
});

describe('a row that toggles', () => {
  it('toggles on Space and runs on ↵; a plain row runs on both', () => {
    expect(menuKeyStep(press(' '), at(1))).toEqual({ kind: 'toggle' });
    expect(menuKeyStep(press('Enter'), at(1))).toEqual({ kind: 'choose' });
    expect(menuKeyStep(press(' '), at(3))).toEqual({ kind: 'choose' });
  });

  it('draws its box as its entry says, wherever it is found', () => {
    const views = menuRowViews({
      rows,
      entries,
      at: -1,
      needle: '',
      rowId: (index) => `row-${index}`,
      platform: 'macos',
    });
    expect(
      views.flatMap((view) =>
        view.kind === 'item' ? [[view.label, view.checked, view.toggle]] : [],
      ),
    ).toEqual([
      ['Bug', true, true],
      ['Feature', false, true],
      ['Any', false, false],
    ]);
  });
});

describe('separators between groups', () => {
  it('drops one at either end, after a heading, or twice in a row', () => {
    const run = vi.fn();
    const grouped: MenuEntry[] = [
      { header: 'NW-1' },
      { separator: true },
      { label: 'Edit', run },
      { separator: true },
      { separator: true },
      { label: 'Delete', run },
      { separator: true },
    ];
    const views = menuRowViews({
      rows: ownRows(grouped),
      entries: grouped,
      at: -1,
      needle: '',
      rowId: (index) => `row-${index}`,
      platform: 'macos',
    });
    expect(views.map((view) => view.kind)).toEqual([
      'heading',
      'item',
      'separator',
      'item',
    ]);
  });
});

describe('a live menu read again', () => {
  // The filters as they are: Status picks Bug.
  let picked = ['Bug'];
  const values = (): MenuEntry[] =>
    ['Bug', 'Feature'].map((label) => ({
      label,
      checked: picked.includes(label),
      toggle: vi.fn(),
      run: vi.fn(),
    }));
  const root = (): MenuEntry[] => [
    {
      label: 'Status',
      meta: picked.join(', ') || 'Any',
      submenu: values,
      run: vi.fn(),
    },
  ];

  it('shows the data as it is now, its open submenu too', async () => {
    const first = root();
    const row = document.createElement('div');
    const levels = [
      rootLevel({
        id: 1,
        entries: first,
        anchor: { x: 0, y: 0 },
        options: {},
        close: vi.fn(),
      }),
      submenuLevel(first[0] as MenuItem, values(), row, false),
    ];
    picked = ['Bug', 'Feature'];
    const next = await relevel(levels, root());
    expect((next[0].entries[0] as MenuItem).meta).toBe('Bug, Feature');
    expect(next[1].entries.map((entry) => (entry as MenuItem).checked)).toEqual(
      [true, true],
    );
    // Still drawn beside its row.
    expect(next[1].anchor).toBe(levels[1].anchor);
  });

  it('drops a submenu whose row is gone', async () => {
    const first = root();
    const levels = [
      rootLevel({
        id: 1,
        entries: first,
        anchor: { x: 0, y: 0 },
        options: {},
        close: vi.fn(),
      }),
      submenuLevel(
        first[0] as MenuItem,
        values(),
        document.createElement('div'),
        false,
      ),
    ];
    expect(await relevel(levels, [])).toHaveLength(1);
  });

  it('keeps a root that isn’t live, and reads its checklist submenu again', async () => {
    const first = root();
    const levels = [
      rootLevel({
        id: 1,
        entries: first,
        anchor: { x: 0, y: 0 },
        options: {},
        close: vi.fn(),
      }),
      submenuLevel(
        first[0] as MenuItem,
        values(),
        document.createElement('div'),
        false,
      ),
    ];
    picked = ['Feature'];
    const next = await relevel(levels);
    expect(next[0].entries).toBe(first);
    expect(next[1].entries.map((entry) => (entry as MenuItem).checked)).toEqual(
      [false, true],
    );
  });

  it('knows a level with a checklist in it', () => {
    const level = (entries: MenuEntry[]) =>
      rootLevel({
        id: 1,
        entries,
        anchor: { x: 0, y: 0 },
        options: {},
        close: vi.fn(),
      });
    expect(
      hasToggles(level([{ label: 'A', checked: true, run: vi.fn() }])),
    ).toBe(false);
    expect(
      hasToggles(
        level([{ label: 'A', checked: true, toggle: vi.fn(), run: vi.fn() }]),
      ),
    ).toBe(true);
  });
});
