import { commandEntry } from '../view-models/commandEntry';
import { useCallback, useState } from 'react';
import { copyableImage } from '../../shared/attachments';
import type { Attachment } from '../../shared/data/models';
import {
  attachmentAction,
  attachmentRef,
  viewable,
} from '../view-models/issuePanel';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';

type MenuPoint = { x: number; y: number };

/**
 * An issue's files: images and videos open in the viewer, other files in
 * Jira. The same open and menu for a tile and for a file in its text.
 */
export function useIssueAttachments(
  issueKey: string,
  attachments: Attachment[],
) {
  const openMenu = useContextMenu();
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);

  const open = (attachment: Attachment) => {
    if (viewable(attachment)) setViewing(attachment.id);
    else void runCommand('attachments.openInJira', { id: attachment.id });
  };

  /** A file's menu: its header, what a click does, Copy Image for an image. */
  const entries = (attachment: Attachment): MenuEntry[] => [
    { header: attachment.filename },
    { label: attachmentAction(attachment), run: () => open(attachment) },
    ...(copyableImage(attachment)
      ? [
          commandEntry(
            'attachments.copyImage',
            () =>
              void runCommand('attachments.copyImage', { id: attachment.id }),
          ),
        ]
      : []),
  ];

  /**
   * A file a description or comment (posted at `near`) embeds: what its
   * `AttachmentRefPresenter` draws, and what a click and its menu do.
   */
  const refOf = (near?: number) => (name: string, block: boolean) => {
    const { found, view } = attachmentRef(attachments, name, block, near);
    return {
      view,
      onOpen: () => found && open(found),
      onMenu: (at?: MenuPoint) => found && void openMenu(entries(found), at),
    };
  };

  const byId = (id: string) => attachments.find((a) => a.id === id);

  return {
    /** The file open in the viewer, and what it steps through. */
    viewing,
    viewerItems: attachments.filter(viewable),
    closeViewer,
    refOf,
    openTile: (id: string) => {
      const attachment = byId(id);
      if (attachment) open(attachment);
    },
    /** A tile's menu: the file's, then Remove file. */
    tileMenu: (id: string, at?: MenuPoint) => {
      const attachment = byId(id);
      if (!attachment) return;
      void openMenu(
        [
          ...entries(attachment),
          { separator: true },
          commandEntry(
            'issues.deleteAttachment',
            () =>
              void runCommand('issues.deleteAttachment', {
                key: issueKey,
                id,
              }),
          ),
        ],
        at,
      );
    },
  };
}
