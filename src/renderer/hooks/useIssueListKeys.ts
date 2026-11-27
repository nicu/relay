import type { CommandId } from '../../shared/commands';
import type { KeyboardEvent, MouseEvent } from 'react';
import {
  focusCommandForKeyPress,
  LIST_KEYS,
  PEOPLE_KEYS,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import { isEmptySpacePress } from '../lib/emptySpace';
import { copyIssues, openIssues } from './openIssues';
import { canRunCommand, runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import {
  issueMenu,
  issuesMenu,
  useIssueEntries,
  useIssueLinks,
} from './useIssueLinks';
import { usePlatform } from './usePlatform';
import { readPeek, setPeek } from './usePeek';

/** S, A, P, L, ⌥E, ⌥B, ⌥L: the row's status, assignee, priority, labels, epic menu; its links. */
const FIELD_KEYS: readonly CommandId[] = [
  'issues.changeStatus',
  'issues.changeAssignee',
  'issues.changePriority',
  'issues.changeLabels',
  'issues.changeEpic',
  'issues.addBlocker',
  'issues.addRelation',
];
/** Those that change a field: on a row in a selection, all of it. */
const SELECTION_FIELD_KEYS: readonly CommandId[] = [
  'issues.changeStatus',
  'issues.changeAssignee',
  'issues.changePriority',
  'issues.changeLabels',
  'issues.changeEpic',
];
type FieldKey =
  | 'issues.changeStatus'
  | 'issues.changeAssignee'
  | 'issues.changePriority'
  | 'issues.changeLabels'
  | 'issues.changeEpic'
  | 'issues.addBlocker'
  | 'issues.addRelation';

/**
 * The keys, key strip and row menu of an issue list or board (My work,
 * an epic's Issues and Board), the same as Inbox's where
 * they apply: X adds the row under the cursor to the selection or takes it
 * out, Space peeks at it, S / A / P / E change its status, assignee,
 * priority or epic, ⇧A assigns it to you, B links what blocks it, L links another, ⌘↵ opens the selection in the browser, ⌘C / ⇧⌘C
 * copy its keys or links, Esc deselects them all (`list.clearSelection`),
 * and with nothing selected closes a peek,
 * ⌥M only mine where the page filters by people (`PEOPLE_KEYS`).
 * The bindings are the keymap's `LIST_KEYS`. A click on the empty space around the rows deselects them too
 * (`onRegionMouseDown`, on the region holding the list or board).
 * `open` is the issue under the list's cursor (⌘K's Select / Deselect).
 */
export function useIssueListKeys({
  selection,
  onSelectionChange,
  open,
}: {
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  open: string | null;
}) {
  const { platform, keymap, acceleratorFor } = usePlatform();
  const linkFor = useIssueLinks();
  const entriesFor = useIssueEntries();
  const { fieldEntries, fieldEntriesMany } = useIssueFieldMenus();
  const openMenu = useContextMenu();

  const toggle = (key: string) => {
    const next = new Set(selection);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectionChange(next);
  };
  useCommandHandler('list.toggleSelect', () => open && toggle(open), !!open);
  const clear = () => onSelectionChange(new Set());
  useCommandHandler('list.clearSelection', clear, selection.size > 0);

  /** A row inside a selection of several: its keys and menu are the selection's. */
  const inSelection = (key: string | undefined) =>
    !!key && selection.size > 1 && selection.has(key);

  /** The selection, else the row under the cursor. */
  const targets = (focused: string | undefined) =>
    selection.size > 0 ? [...selection] : focused ? [focused] : [];

  /**
   * Runs a list key on the row under the cursor (`focused`) or the selection.
   * With neither (a group header under the cursor), the list keeps the key.
   */
  const onKeyDown = (event: KeyboardEvent, focused: string | undefined) => {
    // ⌥M only mine, where the page filters by people (an epic's, a project's).
    const people = viewCommandForKeyPress(event, platform, PEOPLE_KEYS, keymap);
    if (people && canRunCommand(people)) {
      event.preventDefault();
      void runCommand(people as 'epics.onlyMine', undefined);
      return true;
    }
    // C: a new issue, as ⌘N.
    if (focusCommandForKeyPress(event, platform) === 'issues.create') {
      event.preventDefault();
      void runCommand('issues.create', undefined);
      return true;
    }
    const id = viewCommandForKeyPress(event, platform, LIST_KEYS, keymap);
    if (!id) return false;
    // ⌘C copies the selected rows' keys; with none ticked, the text.
    if (id === 'issues.copyKey' && selection.size === 0) return false;
    // Esc with nothing selected closes a peek; else whoever is under the
    // list (a panel) has it.
    if (id === 'list.clearSelection') {
      // A click selects its row: that one alone is no rows ticked.
      const onlyCursor =
        selection.size === 1 && !!focused && selection.has(focused);
      if (selection.size === 0 || (onlyCursor && readPeek() !== null)) {
        if (readPeek() === null) return false;
        event.preventDefault();
        setPeek(null);
        return true;
      }
      event.preventDefault();
      clear();
      return true;
    }
    const field = FIELD_KEYS.includes(id);
    const onRow = id === 'list.toggleSelect' || id === 'issues.peek' || field;
    const keys = targets(focused);
    if (onRow ? !focused : keys.length === 0) return false;
    event.preventDefault();
    const hrefOf = (key: string) => linkFor(key).href;
    if (id === 'list.toggleSelect') {
      if (focused) toggle(focused);
    } else if (id === 'issues.peek') {
      if (focused) void runCommand('issues.peek', { key: focused });
    } else if (field) {
      // On a row inside a selection of several, the selection's menu.
      const all = SELECTION_FIELD_KEYS.includes(id) && inSelection(focused);
      if (focused) {
        void runCommand(
          id as FieldKey,
          all ? { key: focused, keys: [...selection] } : { key: focused },
        );
      }
    } else if (id === 'issues.assignToMe') {
      // ⇧⌥A: the selection, else the row under the cursor, each to you.
      for (const key of keys) void runCommand('issues.assignToMe', { key });
    } else if (id === 'issues.openInBrowser') {
      openIssues(keys, 'browser');
    } else if (id === 'issues.copyKey') {
      copyIssues(keys, 'key', hrefOf);
    } else if (id === 'issues.copyLink') {
      copyIssues(keys, 'link', hrefOf);
    }
    return true;
  };

  /**
   * A row's or card's menu: the issue's own, the view's as its actions. On
   * a row inside a selection of several, the selection's: what applies to
   * all of them (Publish, Discard, open, copy), as Inbox's does.
   */
  const onIssueMenu = (
    key: string,
    at: { x: number; y: number } | undefined,
    extra: MenuEntry[] = [],
  ) =>
    inSelection(key)
      ? void openMenu(
          issuesMenu(
            [...selection],
            (one) => linkFor(one).href,
            acceleratorFor,
            fieldEntriesMany([...selection]),
          ),
          at,
        )
      : void openMenu(
          issueMenu(key, entriesFor(key), {
            fields: fieldEntries(key),
            actions: extra,
          }),
          at,
        );

  /** A press on the empty space under the rows, cards or columns. */
  const onRegionMouseDown = (event: MouseEvent) => {
    if (selection.size > 0 && isEmptySpacePress(event)) {
      void runCommand('list.clearSelection', undefined);
    }
  };

  return {
    onKeyDown,
    onIssueMenu,
    onRegionMouseDown,
  };
}
