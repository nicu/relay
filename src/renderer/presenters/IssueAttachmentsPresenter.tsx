import { AttachmentTile, Text } from '../primitives';
import styles from './IssueAttachmentsPresenter.module.css';

export interface AttachmentTileView {
  id: string;
  name: string;
  /** "240 KB · 2d". */
  meta: string;
  /** The thumbnail URL, for an image the app shows. */
  thumbnail?: string;
  /** What a click does: "View" or "Open in Jira". */
  action: string;
}

interface IssueAttachmentsPresenterProps {
  items: AttachmentTileView[];
  onOpen: (id: string) => void;
}

/** "Attachments" and a tile per file, under the description, as in Jira. */
export function IssueAttachmentsPresenter({
  items,
  onOpen,
}: IssueAttachmentsPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.heading}>
        <Text variant="sideHeading">Attachments</Text>
        <Text variant="detailMuted">{items.length}</Text>
      </span>
      <div className={styles.tiles}>
        {items.map((item) => (
          <AttachmentTile
            key={item.id}
            name={item.name}
            meta={item.meta}
            src={item.thumbnail}
            title={`${item.action}: ${item.name}`}
            onOpen={() => onOpen(item.id)}
          />
        ))}
      </div>
    </section>
  );
}
