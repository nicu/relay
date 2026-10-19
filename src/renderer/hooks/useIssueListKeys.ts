import type { KeyboardEvent } from 'react';
import { LIST_KEYS, viewCommandForKeyPress } from '../../shared/keymap';
import { copyIssues, openIssues } from './openIssues';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries, useIssueLinks } from './useIssueLinks';
import { useListHints } from './useListHints';
import { usePlatform } from './usePlatform';

/**
 * The keys, key strip and row menu of an issue list or board (My work,
 * Searched for, an epic's Issues and Board), the same as Needs me's where
 * they apply: X adds the row under the cursor to the selection or takes it
 * out, Space peeks at it, ⌘↵ opens the selection in the browser, ⌘C / ⇧⌘C
 * copy its keys or links. The bindings are the keymap's `LIST_KEYS`.
 * `open` is the issue the right panel shows (⌘K's Select / Deselect);
 * `peek` shows an issue in it, `issue.peek` unless the view has its own.
 */
export function useIssueListKeys({
  selection,
  onSelectionChange,
  open,
  peek = (key) => void runCommand('issue.peek', { key }),
}: {
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  open: string | null;
  peek?: (key: string) => void;
}) {
  const { platform, keymap } = usePlatform();
  const linkFor = useIssueLinks();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const openMenu = useContextMenu();
  const { hint, hints } = useListHints();

  const toggle = (key: string) => {
    const next = new Set(selection);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };
  useCommandHandler('list.toggleSelect', () => open && toggle(open), !!open);

  /** The selection, else the row under the cursor. */
  const targets = (focused: string | undefined) =>
    selection.size > 0 ? [...selection] : focused ? [focused] : [];

  /**
   * Runs a list key on the row under the cursor (`focused`) or the selection.
   * With neither (a group header under the cursor), the list keeps the key.
   */
  const onKeyDown = (event: KeyboardEvent, focused: string | undefined) => {
    const id = viewCommandForKeyPress(event, platform, LIST_KEYS, keymap);
    if (!id) return false;
    const onRow = id === 'list.toggleSelect' || id === 'issue.peek';
    const keys = targets(focused);
    if (onRow ? !focused : keys.length === 0) return false;
    event.preventDefault();
    const hrefOf = (key: string) => linkFor(key).href;
    if (id === 'list.toggleSelect') {
      if (focused) toggle(focused);
    } else if (id === 'issue.peek') {
      if (focused) peek(focused);
    } else if (id === 'issue.openInBrowser') {
      openIssues(keys, 'browser');
    } else if (id === 'issue.copyKey') {
      copyIssues(keys, 'key', hrefOf);
    } else if (id === 'issue.copyLink') {
      copyIssues(keys, 'link', hrefOf);
    }
    return true;
  };

  /** A row's or card's menu: the issue's own entries, then the view's. */
  const onIssueMenu = (
    key: string,
    at: { x: number; y: number } | undefined,
    extra: MenuEntry[] = [],
  ) =>
    void openMenu(
      [
        ...issueMenu(key, entriesFor(key, { peek }), {
          fields: fieldEntries(key),
        }),
        ...(extra.length > 0 ? [{ separator: true } as const, ...extra] : []),
      ],
      at,
    );

  return {
    onKeyDown,
    onIssueMenu,
    hints: hints([
      ...hint('issue.peek', 'Peek'),
      ...hint('issue.copyKey', 'Copy key'),
    ]),
  };
}
