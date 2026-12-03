import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { isShownItem } from '../../shared/inbox-selection';
import { useMutation } from '../data/useMutation';
import { useInboxCursor } from './useInboxCursor';
import type { InboxList } from './useInboxList';

/**
 * Keeps the open item among the shown rows, and marks it read on arrival.
 * Returns it. What it opens by itself (the first row, in place of one that
 * went) is shown but stays unread until the user goes to it.
 */
export function useInboxOpenItem({
  inbox,
  all,
  items,
  shownSnoozed,
  order,
  keepUnderUnread,
}: InboxList) {
  const [cursor, setCursor] = useInboxCursor();
  // Opening an item reads it; that is not an action to undo.
  const markSeen = useMutation('inboxMarkRead', { undoable: false });
  /** Opens a row by itself: the first, or nothing when none show. */
  const openFirst = (id: string | null) =>
    setCursor({ current: id, snoozeMenu: false, openedBySelf: id });

  // Start on the first item, or where the last launch left off while that
  // item is still here (checked once, when the list first has items). In a
  // layout effect, so the panel never draws "No item selected" before it.
  const checkedStart = useRef(false);
  const start = useEffectEvent(() => {
    if (order.length === 0) return;
    const gone =
      !checkedStart.current &&
      cursor.current !== null &&
      !all.some((item) => item.id === cursor.current);
    checkedStart.current = true;
    if (cursor.current === null || gone) openFirst(order[0]);
  });
  const cursorId = cursor.current;
  const orderKey = order.join();
  useLayoutEffect(() => start(), [cursorId, orderKey]);

  // The open item is always a shown row: one the filter hides (Unread)
  // moves the cursor to the first row, or to nothing when none show, so the
  // panel never shows an item the list doesn't.
  const shown = isShownItem(cursor.current, items, shownSnoozed);
  const keepShown = useEffectEvent(() => {
    if (!inbox.data || shown) return;
    openFirst(order[0] ?? null);
  });
  useLayoutEffect(() => keepShown(), [inbox.data, shown]);

  const currentItem = all.find((item) => item.id === cursor.current);
  // Arriving at an item marks it read; marking it unread while on it sticks.
  // Not one Inbox opened by itself: that waits until the user goes to it
  // (a click on its row too, which clears `openedBySelf`).
  const arrive = useEffectEvent(() => {
    if (!currentItem?.unread) return;
    if (cursor.openedBySelf === currentItem.id) return;
    keepUnderUnread(currentItem.id);
    void markSeen.run({ ids: [currentItem.id] });
  });
  const openedBySelf = cursor.openedBySelf;
  useEffect(() => arrive(), [currentItem?.id, openedBySelf]);

  return currentItem;
}
