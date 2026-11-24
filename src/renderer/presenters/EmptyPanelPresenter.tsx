import type { ReactNode } from 'react';
import { EmptyArt, HeaderBar, Text } from '../primitives';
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
  activity: {
    title: 'Nothing here yet',
    note: 'What you did in Jira and in your linked repositories shows up here.',
  },
  nothing: {
    title: 'Nothing to show',
    note: 'This page has nothing for the side panel.',
  },
};

export type EmptyPanelKind = keyof typeof COPY;

/**
 * The one empty state of a right panel (reference/empty-state): a drawing,
 * what's missing and what picking something shows, centred in the panel,
 * always under the panel's switch header: given `sideSwitch` it draws that
 * header itself (Inbox, Search, an editor with nothing open); inside a
 * panel that has its header already (Errors, Captures) it's the body alone.
 * On issue lists (`issue`) or Inbox (`item`, or `caught-up` when the inbox
 * is empty), Search (`result`), the list pages (`rule`, `skill`,
 * `playbook`, `error`, `capture`); `nothing` beside a page that's gone.
 */
export function EmptyPanelPresenter({
  kind,
  sideSwitch,
}: {
  kind: EmptyPanelKind;
  /** The side panel's switch: drawn in a header over the empty state. */
  sideSwitch?: ReactNode;
}) {
  const empty = <EmptyPanelBody kind={kind} />;
  if (!sideSwitch) return empty;
  return (
    <div className={styles.headed}>
      <HeaderBar testId="empty-panel-header" dense tabs={sideSwitch} />
      {empty}
    </div>
  );
}

function EmptyPanelBody({ kind }: { kind: EmptyPanelKind }) {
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
