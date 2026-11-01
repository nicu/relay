import { AttachmentTile, Text } from '../primitives';
import styles from './IssueAttachmentsPresenter.module.css';

export interface AttachmentTileView {
  id: string;
  name: string;
  /** "240 KB · 2d". */
  meta: string;
  /** The thumbnail URL, for an image or video the app shows. */
  thumbnail?: string;
  /** A video: drawn with a play badge. */
  video?: boolean;
  /** What a click does: "View", "Play" or "Open in Jira". */
  action: string;
}

interface IssueAttachmentsPresenterProps {
  items: AttachmentTileView[];
  onOpen: (id: string) => void;
  /** A tile's menu (Remove file). */
  onMenu?: (id: string, at?: { x: number; y: number }) => void;
}

/** An "Attachments" section under the description: a grid of file tiles. */
export function IssueAttachmentsPresenter({
  items,
  onOpen,
  onMenu,
}: IssueAttachmentsPresenterProps) {
  return (
    <section data-testid="issue-attachments" className={styles.section}>
      <span className={styles.heading}>
        <Text testId="issue-attachments-title" variant="heading">
          Attachments
        </Text>
        <Text testId="issue-attachments-count" variant="count">
          {items.length}
        </Text>
      </span>
      <div className={styles.tiles}>
        {items.map((item) => (
          <AttachmentTile
            key={item.id}
            testId={{ id: 'issue-attachment', 'data-attachment-id': item.id }}
            name={item.name}
            meta={item.meta}
            src={item.thumbnail}
            video={item.video}
            title={`${item.action}: ${item.name}`}
            onOpen={() => onOpen(item.id)}
            onMenu={onMenu && ((at) => onMenu(item.id, at))}
          />
        ))}
      </div>
    </section>
  );
}
