import { describe, expect, it, vi } from 'vitest';
import type { MenuEntry } from '../../hooks/useContextMenu';
import { projectChooserRows } from '../projectChooser';

const projects = [
  { key: 'SHIP', name: 'Shipping' },
  { key: 'AIR', name: 'AIR' },
  { key: 'OPS', name: 'operations' },
];
const rowsOf = (entries: MenuEntry[]) =>
  entries.flatMap((entry) => ('label' in entry ? [entry] : []));

describe('projectChooserRows', () => {
  it('lists every project by name, ticked while shown, its key beside a name that isn’t it', () => {
    const rows = rowsOf(
      projectChooserRows(projects, { pinned: [], hidden: ['OPS'] }, vi.fn()),
    ).slice(2);
    expect(rows.map((row) => [row.label, row.checked, row.meta])).toEqual([
      ['AIR', true, undefined],
      ['operations', false, 'OPS'],
      ['Shipping', true, 'SHIP'],
    ]);
  });

  it('a box flips its project; Show all and Hide all take every one', () => {
    const setHidden = vi.fn();
    const [showAll, hideAll, air, ops] = rowsOf(
      projectChooserRows(projects, { pinned: [], hidden: ['OPS'] }, setHidden),
    );
    air.toggle?.();
    expect(setHidden).toHaveBeenLastCalledWith(['AIR'], true);
    ops.toggle?.();
    expect(setHidden).toHaveBeenLastCalledWith(['OPS'], false);
    hideAll.run();
    expect(setHidden).toHaveBeenLastCalledWith(['AIR', 'OPS', 'SHIP'], true);
    expect(showAll.enabled).toBe(true);
  });

  it('Show all waits for something hidden, Hide all for something shown', () => {
    const [showAll, hideAll] = rowsOf(
      projectChooserRows(projects, { pinned: [], hidden: [] }, vi.fn()),
    );
    expect(showAll.enabled).toBe(false);
    expect(hideAll.enabled).toBe(true);
  });
});
