import { useRef } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { inboxTargets, openAfterLeaving } from '../../shared/inbox-selection';
import { useMutation } from '../data/useMutation';
import { useBulkSnooze } from './useBulkSnooze';
import { runCommand, useCommandHandler } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import type { InboxPicks } from './useInboxPicks';

/** Commands that act on "the targets": the ticked rows, else the open item. */
export type TargetCommand =
  | 'inbox.doneSelected'
  | 'inbox.dismissSelected'
  | 'inbox.snoozeSelected'
  | 'inbox.toggleReadSelected';

/**
 * Inbox's window commands: each resolves its targets, then clears, snoozes
 * or marks them, and the open item moves on from what left.
 */
export function useInboxTriage({
  all,
  order,
  currentItem,
  picks,
}: {
  all: readonly InboxItem[];
  order: string[];
  currentItem: InboxItem | undefined;
  picks: InboxPicks;
}) {
  const [cursor, setCursor] = useInboxCursor();
  const { picked, picking, anchor } = picks;
  const clear = useMutation('inboxClear');
  const snooze = useMutation('inboxSnooze');
  const bulkSnooze = useBulkSnooze(all);

  // A row menu acts on its own row(s): commands read these while they run.
  const forced = useRef<string[] | null>(null);
  const targets = () => forced.current ?? inboxTargets(picked, cursor.current);
  const runOn = (ids: string[], id: TargetCommand) => {
    forced.current = ids;
    try {
      void runCommand(id, undefined);
    } finally {
      forced.current = null;
    }
  };

  const stopPicking = () => {
    picks.endRun();
    setCursor({ picked: new Set(), anchor: null });
    bulkSnooze.setIds(null);
  };

  // After items leave, open the one that took their place (or keep the open
  // one if it stayed), and drop them from the ticked set.
  const moveOn = (gone: string[]) => {
    picks.endRun();
    bulkSnooze.setIds(null);
    setCursor({
      current: openAfterLeaving(order, cursor.current, gone),
      picked: new Set([...cursor.picked].filter((id) => !gone.includes(id))),
      anchor: anchor && !gone.includes(anchor) ? anchor : null,
      snoozeMenu: false,
    });
  };

  const finish = (how: 'done' | 'dismissed') => {
    const ids = targets();
    if (ids.length === 0) return;
    moveOn(ids);
    void clear.run({ ids, how });
  };

  useCommandHandler('inbox.doneSelected', () => finish('done'));
  useCommandHandler('inbox.dismissSelected', () => finish('dismissed'));
  // While rows are ticked the menu opens from the bulk bar; otherwise from
  // the detail panel. Never both.
  useCommandHandler('inbox.snoozeSelected', () => {
    const ids = targets();
    if (ids.length === 0) return;
    if (picking) {
      bulkSnooze.setIds(bulkSnooze.ids ? null : ids);
      if (cursor.snoozeMenu) setCursor({ snoozeMenu: false });
      return;
    }
    bulkSnooze.setIds(null);
    setCursor({
      current: ids[0],
      snoozeMenu: ids[0] !== cursor.current || !cursor.snoozeMenu,
    });
    void runCommand('view.showSidePanel', undefined);
  });
  useCommandHandler('inbox.snoozeSelectedUntil', ({ until, condition }) => {
    const ids = bulkSnooze.ids ?? targets();
    if (ids.length === 0) return;
    moveOn(ids);
    void snooze.run({ ids, until, condition });
  });
  useCommandHandler('inbox.comment', () => {
    const key = currentItem?.issue?.key;
    if (key) void runCommand('issues.comment', { key });
  });
  // Read if any is unread; otherwise all unread again.
  useCommandHandler('inbox.toggleReadSelected', () => {
    const ids = targets();
    if (ids.length > 0) void runCommand('inbox.toggleRead', { ids });
  });

  return {
    targets,
    runOn,
    stopPicking,
    snoozeOpen: bulkSnooze.ids !== null,
    snoozeRef: bulkSnooze.anchorRef,
  };
}

export type InboxTriage = ReturnType<typeof useInboxTriage>;
