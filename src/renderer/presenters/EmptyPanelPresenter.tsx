import { EmptyArt, Text } from '../primitives';
import styles from './EmptyPanelPresenter.module.css';

const COPY = {
  issue: {
    title: 'No issue selected',
    note: 'Pick an issue to see its description, comments and activity.',
  },
  item: {
    title: 'No item selected',
    note: 'Pick an item to see what happened and why it needs you.',
  },
  thread: {
    title: 'No thread selected',
    note: 'Pick a thread to read its messages and what they ask.',
  },
  log: {
    title: 'No entry selected',
    note: 'Pick a log entry to see its whole message and data.',
  },
  'caught-up': {
    title: 'Nothing needs you',
    note: "You're all caught up. New activity on your issues shows up here.",
  },
};

export type EmptyPanelKind = keyof typeof COPY;

/**
 * The right panel with nothing open (reference/empty-state): a drawing,
 * what's missing and what picking something shows, centred in the panel.
 * On issue lists (`issue`), Inbox (`item`, or `caught-up` when the
 * inbox is empty), the Mail page (`thread`) or Logs (`log`).
 */
export function EmptyPanelPresenter({ kind }: { kind: EmptyPanelKind }) {
  const { title, note } = COPY[kind];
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
