import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './SyncMark.module.css';

/**
 * A change that hasn't reached Jira, beside what changed (a chip, a comment's
 * time, a card): a grey dashed up-arrow while it waits, a red "!" once Jira
 * refused it. Words stay in its tooltip (docs/data-layer.md › Outbox).
 */
/** A mark as a presenter takes it. */
export interface SyncMarkView {
  state: 'pending' | 'failed';
  title: string;
}

export function SyncMark({
  testId,
  state,
  title,
  size = 'sm',
}: {
  testId?: TestId;
  state: 'pending' | 'failed';
  /** "Status not in Jira yet", or why Jira refused it. */
  title: string;
  size?: 'xs' | 'sm';
}) {
  return (
    <span
      {...testAttrs(testId, 'sync-mark')}
      data-state={state}
      className={
        state === 'failed' ? `${styles.mark} ${styles.failed}` : styles.mark
      }
      title={title}
      role="img"
      aria-label={title}
    >
      <Icon name={state === 'failed' ? 'refused' : 'outbox'} size={size} />
    </span>
  );
}
