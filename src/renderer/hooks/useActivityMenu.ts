import { useCallback } from 'react';
import type { MenuPoint } from '../primitives';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueEntries } from './useIssueLinks';

/**
 * Opens a thread entry's menu: the caller's entries (Inbox's), then
 * opening it in the browser and copying its link (to the comment, when it is
 * one). The same menu from a right-click, its ⋯ and ⇧F10 on the list's
 * cursor.
 */
export function useActivityMenu() {
  const entriesFor = useIssueEntries();
  const openMenu = useContextMenu();
  return useCallback(
    (
      issueKey: string | undefined,
      commentId: string | null,
      extra: MenuEntry[] = [],
      at?: MenuPoint,
    ) => {
      const issue = entriesFor(issueKey, { commentId });
      // The shared entries first, in the order every issue menu keeps,
      // then the entry's own (docs/ui-structure.md › Menus).
      return openMenu(
        [
          issue.openInBrowser,
          { separator: true },
          issue.copyLink,
          ...(extra.length > 0 ? [{ separator: true } as const, ...extra] : []),
        ],
        at,
      );
    },
    [entriesFor, openMenu],
  );
}
