import type { KeyboardEvent, MouseEvent } from 'react';
import type { CommandId } from '../../shared/commands';
import type { InboxItem } from '../../shared/data/inbox';
import {
  INBOX_LIST_KEYS,
  isModPress,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import type { InboxRow } from '../view-models/inboxTree';
import { runCommand, useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import type { InboxPicks } from './useInboxPicks';
import type { InboxRowActions } from './useInboxRowActions';
import type { InboxTriage } from './useInboxTriage';
import { usePlatform } from './usePlatform';

/** List keys that act on the row under the cursor's issue, by its key. */
const ROW_ISSUE_COMMANDS = [
  'issues.changeStatus',
  'issues.changeAssignee',
  'issues.changePriority',
  'issues.changeLabels',
  'issues.changeEpic',
  'issues.assignToMe',
  'issues.addBlocker',
  'issues.addRelation',
  'comments.reply',
] as const;

const isRowIssueCommand = (
  command: CommandId,
): command is (typeof ROW_ISSUE_COMMANDS)[number] =>
  (ROW_ISSUE_COMMANDS as readonly CommandId[]).includes(command);

/** Inbox's list: its keys while it has focus, and what a click adds. */
export function useInboxListKeys({
  order,
  picks,
  triage: { targets, stopPicking },
  actions: { openInApp, openInBrowser, copy },
}: {
  order: string[];
  picks: InboxPicks;
  triage: InboxTriage;
  actions: InboxRowActions;
}) {
  const [cursor, setCursor] = useInboxCursor();
  const { platform, keymap } = usePlatform();
  const { picked, picking, anchor } = picks;

  // A list key on the row under the cursor (`item`), the ticked rows or the
  // open item; Inbox's own commands read their targets themselves.
  const runListKey = (command: CommandId, item: InboxItem | undefined) => {
    if (command === 'list.toggleSelect') {
      if (item) picks.toggle(item.id);
    } else if (command === 'issues.peek') {
      if (item) setCursor({ current: item.id });
      void runCommand('view.showSidePanel', undefined);
    } else if (command === 'issues.openInBrowser') {
      openInBrowser(targets());
    } else if (isRowIssueCommand(command)) {
      const key = item?.issue?.key;
      if (key) void runCommand(command, { key });
    } else if (command === 'issues.copyKey' || command === 'issues.copyLink') {
      const ids = picking ? picked : item ? [item.id] : targets();
      copy(ids, command === 'issues.copyKey' ? 'key' : 'link');
    } else {
      void runCommand(command, undefined);
    }
  };

  const onKeyDown = (event: KeyboardEvent, focused: InboxRow | undefined) => {
    picks.extendFrom(null);
    const item = focused?.kind === 'item' ? focused.item : undefined;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.altKey && !event.shiftKey && event.key === 'a') {
      event.preventDefault();
      picks.tick(order, anchor);
      return true;
    }
    // Every list's keys (X, Space, S, A, P, ⌘↵, ⌘C, ⇧⌘C) and Inbox's own
    // (⌥D, ⌥Z, ⌥N, ⌥C, ⌥R, ⌥U, ⇧⌥U, ⇧⌫): only while the list has focus.
    const command = viewCommandForKeyPress(
      event,
      platform,
      INBOX_LIST_KEYS,
      keymap,
    );
    // Esc: unticks the rows; with none ticked it keeps the open item and
    // bubbles.
    if (command === 'list.clearSelection') {
      if (!picking) return true;
      event.preventDefault();
      stopPicking();
      return true;
    }
    if (command) {
      event.preventDefault();
      runListKey(command, item);
      return true;
    }
    if (mod || event.altKey) return false;
    // Shift+↑↓: the list moves (and opens); the move then ticks.
    const extendKey = ['ArrowDown', 'ArrowUp'].includes(event.key);
    if (event.shiftKey && extendKey && item) {
      picks.extendFrom(item.id);
      return false;
    }
    if (event.key === 'Enter' && item) {
      event.preventDefault();
      openInApp(item.id);
      return true;
    }
    return false;
  };

  // ⌘K's Deselect All: unticks the rows.
  useCommandHandler('list.clearSelection', stopPicking, picking);

  // ⌘K's Select / Deselect: the open item.
  useCommandHandler(
    'list.toggleSelect',
    () => cursor.current && picks.toggle(cursor.current),
    !!cursor.current,
  );

  // Shift-click ticks a range, ⌘/Ctrl-click opens in the browser, and a
  // right-click leaves the open item alone (its menu names the row).
  const onItemMouseDown = (row: InboxRow, event: MouseEvent) => {
    if (row.kind !== 'item') return false;
    const isMac = platform === 'macos';
    if (event.button === 2 || (isMac && event.ctrlKey)) return true;
    if (event.button !== 0) return false;
    if (event.shiftKey) {
      event.preventDefault();
      picks.tickRange(row.item.id);
      return true;
    }
    if (isModPress(event, platform)) {
      event.preventDefault();
      openInBrowser([row.item.id]);
      return true;
    }
    return false;
  };

  return { onKeyDown, onItemMouseDown };
}
