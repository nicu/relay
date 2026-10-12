import { AttachmentChip, AttachmentImage } from '../primitives';

export type AttachmentRefView =
  /** An image the app shows: its thumbnail inline, or a chip in a sentence. */
  | { kind: 'image'; name: string; src: string; block: boolean }
  /** Any other file: a chip that opens it in Jira. */
  | { kind: 'file'; name: string }
  /** A name the issue no longer lists. */
  | { kind: 'missing'; name: string };

interface AttachmentRefPresenterProps {
  view: AttachmentRefView;
  onOpen: () => void;
}

/** A file embedded in a description or comment, drawn where it sits in the text. */
export function AttachmentRefPresenter({
  view,
  onOpen,
}: AttachmentRefPresenterProps) {
  switch (view.kind) {
    case 'image':
      return view.block ? (
        <AttachmentImage name={view.name} src={view.src} onOpen={onOpen} />
      ) : (
        <AttachmentChip
          name={view.name}
          icon="image"
          title={`View ${view.name}`}
          onOpen={onOpen}
        />
      );
    case 'file':
      return (
        <AttachmentChip
          name={view.name}
          icon="file"
          title={`Open ${view.name} in Jira`}
          onOpen={onOpen}
        />
      );
    case 'missing':
      return (
        <AttachmentChip
          name={view.name}
          icon="paperclip"
          title={`${view.name} is no longer attached`}
        />
      );
  }
}
