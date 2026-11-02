import type { Attachment } from '../../shared/data/models';
import { useNow } from '../hooks/useNow';
import { IssueAttachmentsPresenter } from '../presenters/IssueAttachmentsPresenter';
import { attachmentTile } from '../view-models/issuePanel';

/** An issue's files as tiles, each aged as of now. */
export function IssueAttachmentsContainer({
  attachments,
  onOpen,
  onMenu,
}: {
  attachments: Attachment[];
  onOpen: (id: string) => void;
  onMenu: (id: string, at?: { x: number; y: number }) => void;
}) {
  const now = useNow();
  return (
    <IssueAttachmentsPresenter
      items={attachments.map((attachment) => attachmentTile(attachment, now))}
      onOpen={onOpen}
      onMenu={onMenu}
    />
  );
}
