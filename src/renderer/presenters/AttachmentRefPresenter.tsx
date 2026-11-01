import {
  AttachmentChip,
  AttachmentImage,
  AttachmentVideo,
} from '../primitives';

export type AttachmentRefView =
  /** An image the app shows: its thumbnail inline, or a chip in a sentence. */
  | { kind: 'image'; name: string; src: string; block: boolean }
  /** A video the app plays: its poster inline, or a chip in a sentence. */
  | { kind: 'video'; name: string; poster: string; block: boolean }
  /** Any other file: a chip that opens it in Jira. */
  | { kind: 'file'; name: string }
  /** A name the issue no longer lists. */
  | { kind: 'missing'; name: string };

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
