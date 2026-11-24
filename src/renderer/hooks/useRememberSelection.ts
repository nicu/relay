import { useEffect, useRef } from 'react';
import { runCommand } from './useCommands';
import { setInboxCursor, useInboxCursor } from './useInboxCursor';
import { setIssueCursor, useIssueCursor } from './useIssueCursor';
import { LIST_PAGE_CURSORS, LIST_PAGE_IDS } from './listPageCursors';
import { readStore } from './useStore';

/** Cursor moves settle this long before they're written down. */
const SETTLE = 400;

/**
 * Keeps what is open (the Inbox item, a list's issue, each list page's
 * item) for the next launch, and with `restore` puts back what was open
 * last time, once per window: every list comes back on its cursor, or on
 * its first row when that one has gone. Mount once, in the main window.
 */
export function useRememberSelection(restore: boolean) {
  const restored = useRef(false);
  if (!restored.current) {
    restored.current = true;
    const place = restore ? readStore('app.place') : null;
    if (place?.inboxItem) setInboxCursor({ current: place.inboxItem });
    if (place?.issue?.key) setIssueCursor(place.issue);
    for (const id of LIST_PAGE_IDS) {
      const kept = place?.lists?.[id];
      if (kept) LIST_PAGE_CURSORS[id].select(kept);
    }
  }

  const [inbox] = useInboxCursor();
  const [issue] = useIssueCursor();
  const inboxItem = inbox.current;
  const { view, key } = issue;
  const lists = useListPageItems();
  const listsKey = JSON.stringify(lists);
  useEffect(() => {
    const kept = JSON.parse(listsKey) as Record<string, string | null>;
    const timer = setTimeout(() => {
      void runCommand('nav.rememberSelection', {
        inboxItem,
        issue: { view, key },
        lists: kept,
      });
    }, SETTLE);
    return () => clearTimeout(timer);
  }, [inboxItem, view, key, listsKey]);
}

/** Each list page's open item, by page. */
function useListPageItems(): Record<string, string | null> {
  const items: Record<string, string | null> = {};
  for (const id of LIST_PAGE_IDS) {
    // A fixed list of pages: the same hooks in the same order every render.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    items[id] = LIST_PAGE_CURSORS[id].use().current;
  }
  return items;
}
