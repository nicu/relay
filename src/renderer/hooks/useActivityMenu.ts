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
    'comment.edit',
    () => void runCommand('comment.edit', { key, id }),
  ),
  commandEntry(
    'comment.delete',
    () => void runCommand('comment.delete', { key, id }),
  ),
];

/**
 * Opens a thread entry's menu: opening it in the browser and copying its
 * link (to the comment, when it is one), Reply and Record as Decision on a
 * comment (on the text selected as the menu opens, else the whole
 * comment), then the caller's entries (Inbox's). The same menu from a
 * right-click, its ⋯ and ⇧F10 on the list's cursor.
 */
export function useActivityMenu() {
  const entriesFor = useIssueEntries();
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  return useCallback(
    (
      issueKey: string | undefined,
      commentId: string | null,
      extra: MenuEntry[] = [],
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
                'comment.reply',
                () =>
                  void runCommand('comment.reply', {
                    key: issueKey,
                    id: commentId,
                  }),
                { accelerator: acceleratorFor('comment.reply') },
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
      // The shared entries first, in the order every issue menu keeps,
      // then the entry's own (docs/ui-structure.md › Menus).
      return openMenu(
        [
          issue.openInBrowser,
          { separator: true },
          issue.copyLink,
          ...reply,
          ...(extra.length > 0 ? [{ separator: true } as const, ...extra] : []),
        ],
        at,
      );
    },
    [entriesFor, openMenu, acceleratorFor],
  );
}
