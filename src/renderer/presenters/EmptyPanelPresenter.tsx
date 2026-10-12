import { EmptyArt, Text } from '../primitives';
import styles from './EmptyPanelPresenter.module.css';

/**
 * The right panel with nothing open (reference/empty-state): a drawing,
 * what's missing and what picking something shows, centred in the panel.
 */
export function EmptyPanelPresenter({
  title,
  note,
}: {
  title: string;
  note: string;
}) {
  return (
    <div className={styles.panel} role="status">
      <div className={styles.empty}>
        <EmptyArt />
        <span className={styles.text}>
          <Text variant="heading">{title}</Text>
          <Text variant="detailMuted">{note}</Text>
        </span>
      </div>
    </div>
  );
}
