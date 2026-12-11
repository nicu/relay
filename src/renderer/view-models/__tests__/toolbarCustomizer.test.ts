import { describe, expect, it, vi } from 'vitest';
import { MODULES_ALL } from '../../../shared/modules';
import { TOOLBARS_DEFAULT, toolbarItems } from '../../../shared/toolbars';
import type { MenuEntry } from '../../hooks/useContextMenu';
import { toolbarCustomizerRows } from '../toolbarCustomizer';

type Row = Extract<MenuEntry, { label: string }>;
const row = (rows: MenuEntry[], testId: string) =>
  rows.find((one) => 'label' in one && one.testId === testId) as Row;
const issueRows = (setHidden = vi.fn()) =>
  toolbarCustomizerRows(
    'issue',
    toolbarItems('issue'),
    TOOLBARS_DEFAULT.issue,
    setHidden,
  );

describe('toolbarCustomizerRows', () => {
  it('lists one toolbar: ticked while shown, unticked while in the ⋯', () => {
    const rows = issueRows();
    expect(row(rows, 'menu-item-toolbar-issue-timer').checked).toBe(true);
    expect(row(rows, 'menu-item-toolbar-issue-copyLink').checked).toBe(false);
    expect(rows.some((one) => 'header' in one)).toBe(false);
  });

  it('Show all shows every hidden control at once', () => {
    const setHidden = vi.fn();
    row(issueRows(setHidden), 'menu-item-toolbar-show-all').run();
    expect(setHidden).toHaveBeenCalledWith(
      ['attach', 'copyLink', 'openInBrowser'],
      false,
    );
  });

  it('a box hides a shown control and shows a hidden one', () => {
    const setHidden = vi.fn();
    const rows = issueRows(setHidden);
    row(rows, 'menu-item-toolbar-issue-pin').toggle?.();
    row(rows, 'menu-item-toolbar-issue-copyLink').toggle?.();
    expect(setHidden.mock.calls).toEqual([
      [['pin'], true],
      [['copyLink'], false],
    ]);
  });

  it('⌘K offers My work | Standup on My work only, where it’s drawn', () => {
    const ids = (page: string) =>
      toolbarItems('issues', MODULES_ALL, { page }).map((item) => item.id);
    expect(ids('my-work')).toContain('views');
    expect(ids('project:CARS')).not.toContain('views');
  });

  it('a bar’s Configure lists only what that bar draws', () => {
    // A project's header draws New issue; its filter bar View and Layouts.
    const ids = (drawn: string[]) =>
      toolbarItems('issues', MODULES_ALL, { drawn }).map((item) => item.id);
    expect(ids(['newIssue'])).toEqual(['newIssue']);
    expect(ids(['display', 'layout'])).toEqual(['display', 'layout']);
  });
});
