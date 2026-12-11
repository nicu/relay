import { describe, expect, it, vi } from 'vitest';
import { MODULES_NEW } from '../../../shared/modules';
import { TOOLBARS_DEFAULT } from '../../../shared/toolbars';
import type { MenuEntry } from '../../hooks/useContextMenu';
import { toolbarCustomizerRows } from '../toolbarCustomizer';

type Row = Extract<MenuEntry, { label: string }>;
const row = (rows: MenuEntry[], testId: string) =>
  rows.find((one) => 'label' in one && one.testId === testId) as Row;

describe('toolbarCustomizerRows', () => {
  it('ticks the controls shown and leaves those in the ⋯ unticked', () => {
    const rows = toolbarCustomizerRows(
      ['issue'],
      TOOLBARS_DEFAULT,
      MODULES_NEW,
      vi.fn(),
    );
    expect(row(rows, 'menu-item-toolbar-issue-timer').checked).toBe(true);
    expect(row(rows, 'menu-item-toolbar-issue-copyLink').checked).toBe(false);
    // One toolbar: no heading over it.
    expect(rows.some((one) => 'header' in one)).toBe(false);
  });

  it('names each toolbar where a page has two, and Show all shows every one', () => {
    const setHidden = vi.fn();
    const rows = toolbarCustomizerRows(
      ['issues', 'issue'],
      { ...TOOLBARS_DEFAULT, issues: ['layout'] },
      MODULES_NEW,
      setHidden,
    );
    expect(rows.filter((one) => 'header' in one)).toEqual([
      { header: 'Issue lists' },
      { header: 'Issue' },
    ]);
    row(rows, 'menu-item-toolbar-show-all').run();
    expect(setHidden).toHaveBeenCalledWith('issues', ['layout'], false);
    expect(setHidden).toHaveBeenCalledWith(
      'issue',
      ['attach', 'copyLink', 'openInBrowser'],
      false,
    );
  });

  it('a box hides a shown control and shows a hidden one', () => {
    const setHidden = vi.fn();
    const rows = toolbarCustomizerRows(
      ['issue'],
      TOOLBARS_DEFAULT,
      MODULES_NEW,
      setHidden,
    );
    row(rows, 'menu-item-toolbar-issue-pin').toggle?.();
    row(rows, 'menu-item-toolbar-issue-copyLink').toggle?.();
    expect(setHidden.mock.calls).toEqual([
      ['issue', ['pin'], true],
      ['issue', ['copyLink'], false],
    ]);
  });
});
