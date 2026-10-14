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
}

/** An "Attachments" section under the description: a grid of file tiles. */
export function IssueAttachmentsPresenter({
  items,
  onOpen,
}: IssueAttachmentsPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.heading}>
        <Text variant="heading">Attachments</Text>
        <Text variant="count">{items.length}</Text>
      </span>
      <div className={styles.tiles}>
        {items.map((item) => (
          <AttachmentTile
            key={item.id}
            name={item.name}
            meta={item.meta}
            src={item.thumbnail}
            video={item.video}
            title={`${item.action}: ${item.name}`}
            onOpen={() => onOpen(item.id)}
          />
        ))}
      </div>
    </section>
  );
}
