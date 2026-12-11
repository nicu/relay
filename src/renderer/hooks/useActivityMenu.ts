import { useCallback } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { selectedText } from '../lib/selectedText';
import type { MenuPoint } from '../primitives';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';

/** Edit and Delete, for a menu of one of the user's comments. */
export const ownCommentEntries = (key: string, id: string): MenuEntry[] => [
  commandEntry(
    'comments.edit',
    () => void runCommand('comments.edit', { key, id }),
  ),
  { separator: true },
  commandEntry(
    'comments.delete',
    () => void runCommand('comments.delete', { key, id }),
  ),
];

/** A thread entry menu's rows beyond the shared ones. */
export interface ActivityMenuRows {
  /** Atop the menu: what the surface does from it (Inbox's, Show suggestion). */
  lead?: MenuEntry[];
  /** Last: the entry's own (your comment's or worklog's Edit | Delete). */
  own?: MenuEntry[];
}

/**
 * Opens a thread entry's menu: the surface's rows (`lead`) | opening it in
 * the browser | copying its link (to the comment, when it is one) | Reply
 * and Record as Decision on a comment (on the text selected as the menu
 * opens, else the whole comment) | the entry's own rows. The same menu from
 * a right-click, its ⋯ and ⇧F10 on the list's cursor.
 */
export function useActivityMenu() {
  const entriesFor = useIssueEntries();
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  return useCallback(
    (
      issueKey: string | undefined,
      commentId: string | null,
      { lead = [], own = [] }: ActivityMenuRows = {},
      at?: MenuPoint,
    ) => {
      const issue = entriesFor(issueKey, { commentId });
      // The selection as the menu opens: a decision is recorded from it.
      const text = selectedText();
      const reply: MenuEntry[] =
        issueKey && commentId
          ? [
              { separator: true },
              commandEntry(
                'comments.reply',
                () =>
                  void runCommand('comments.reply', {
                    key: issueKey,
                    id: commentId,
                  }),
                { accelerator: acceleratorFor('comments.reply') },
              ),
              commandEntry(
                'decisions.record',
                () =>
                  void runCommand('decisions.record', {
                    key: issueKey,
                    commentId,
                    ...(text ? { text } : {}),
                  }),
              ),
            ]
          : [];
      // The shared entries in the order every issue menu keeps, between
      // the surface's and the entry's own (docs/ui-structure.md › Menus).
      // A separator first, last or doubled is dropped as the menu draws.
      return openMenu(
        [
          ...lead,
          { separator: true },
          issue.openInBrowser,
          { separator: true },
          issue.copyLink,
          ...reply,
          { separator: true },
          ...own,
        ],
        at,
      );
    },
    [entriesFor, openMenu, acceleratorFor],
  );
}
