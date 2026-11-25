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
    note: 'You’re all caught up. New activity on your issues shows up here.',
  },
  result: {
    title: 'No result selected',
    note: 'Pick a result to see its issue, comment, commit or doc.',
  },
  rule: {
    title: 'No rule open',
    note: 'Pick a rule in the list, or start a new one.',
  },
  skill: {
    title: 'No skill open',
    note: 'Pick a skill in the list, or start a new one.',
  },
  playbook: {
    title: 'No playbook open',
    note: 'Pick a playbook in the list, or start a new one.',
  },
  error: {
    title: 'No error selected',
    note: 'Pick one in the list to read it in full.',
  },
  capture: {
    title: 'No capture selected',
    note: 'Pick one in the list to see it here.',
  },
};

export type EmptyPanelKind = keyof typeof COPY;

/**
 * The one empty state of a right panel (reference/empty-state): a drawing,
 * what's missing and what picking something shows, centred in the panel,
 * one way wherever it shows (docs/ui-structure.md › Page layouts).
 * On issue lists (`issue`) or Inbox (`item`, or `caught-up` when the inbox
 * is empty), Search (`result`), the list pages (`rule`, `skill`,
 * `playbook`, `error`, `capture`).
 */
export function EmptyPanelPresenter({ kind }: { kind: EmptyPanelKind }) {
  const { title, note } = COPY[kind];
  return (
    <div
      data-testid="empty-panel"
      data-kind={kind}
      className={styles.panel}
      role="status"
    >
      <div className={styles.empty}>
        <EmptyArt />
        <span className={styles.text}>
          <Text testId="empty-panel-title" variant="heading">
            {title}
          </Text>
          <Text testId="empty-panel-note" variant="detailMuted">
            {note}
          </Text>
        </span>
      </div>
    </div>
  );
}
