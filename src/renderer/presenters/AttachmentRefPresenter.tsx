import {
  AttachmentChip,
  AttachmentImage,
  AttachmentVideo,
} from '../primitives';
import type { AttachmentRefView } from '../view-models/issuePanel';

interface AttachmentRefPresenterProps {
  view: AttachmentRefView;
  onOpen: () => void;
  /** An inline image's menu (Copy Image). */
  onMenu?: (at?: { x: number; y: number }) => void;
}

/** A file embedded in a description or comment, drawn where it sits in the text. */
export function AttachmentRefPresenter({
  view,
  onOpen,
  onMenu,
}: AttachmentRefPresenterProps) {
  const testId = { id: 'attachment-ref', 'data-attachment-kind': view.kind };
  switch (view.kind) {
    case 'image':
      return view.block ? (
        <AttachmentImage
          testId={testId}
          name={view.name}
          src={view.src}
          onOpen={onOpen}
          onMenu={onMenu}
        />
      ) : (
        <AttachmentChip
          testId={testId}
          name={view.name}
          icon="image"
          title={`View ${view.name}`}
          onOpen={onOpen}
        />
      );
    case 'video':
      return view.block ? (
        <AttachmentVideo
          testId={testId}
          name={view.name}
          poster={view.poster}
          onOpen={onOpen}
        />
      ) : (
        <AttachmentChip
          testId={testId}
          name={view.name}
          icon="video"
          title={`Play ${view.name}`}
          onOpen={onOpen}
        />
      );
    case 'file':
      return (
        <AttachmentChip
          testId={testId}
          name={view.name}
          icon="file"
          title={`Open ${view.name} in Jira`}
          onOpen={onOpen}
        />
      );
    case 'missing':
      return (
        <AttachmentChip
          testId={testId}
          name={view.name}
          icon="paperclip"
          title={`${view.name} is no longer attached`}
        />
      );
  }
}
