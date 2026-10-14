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
  'caught-up': {
    title: 'Nothing needs you',
    note: "You're all caught up. New activity on your issues shows up here.",
  },
  'epic-loading': {
    title: 'Loading the epic’s issues',
    note: 'Fetching them from Jira for the first time. Next time they open instantly.',
    art: 'fetch',
  },
  'epic-offline': {
    title: 'The epic’s issues aren’t here yet',
    note: 'They load from Jira once you’re online.',
    art: 'fetch',
  },
} satisfies Record<
  string,
  { title: string; note: string; art?: 'pick' | 'fetch' }
>;

export type EmptyPanelKind = keyof typeof COPY;

/**
 * The right panel with nothing open (reference/empty-state): a drawing,
 * what's missing and what picking something shows, centred in the panel.
 * On issue lists (`issue`) or Needs me (`item`, or `caught-up` when the
 * inbox is empty); an epic page's issues before their first fetch
 * (`epic-loading`, or `epic-offline` while Jira can't be reached).
 */
export function EmptyPanelPresenter({ kind }: { kind: EmptyPanelKind }) {
  const copy: { title: string; note: string; art?: 'pick' | 'fetch' } =
    COPY[kind];
  const { title, note } = copy;
  return (
    <div className={styles.panel} role="status">
      <div className={styles.empty}>
        <EmptyArt variant={copy.art} />
        <span className={styles.text}>
          <Text variant="heading">{title}</Text>
          <Text variant="detailMuted">{note}</Text>
        </span>
      </div>
    </div>
  );
}
