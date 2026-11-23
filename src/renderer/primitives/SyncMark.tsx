import { Icon } from './Icon';
import { Spinner } from './Spinner';
import { testAttrs, type TestId } from './testId';
import styles from './SyncMark.module.css';

/**
 * A change that hasn't reached Jira, beside what changed (a chip, a comment's
 * time, a card): a quiet spinner while it waits, a red "!" once Jira
 * refused it, each the size of a row's icon. Words stay in its tooltip
 * (docs/data-layer.md › Outbox).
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
}: {
  testId?: TestId;
  state: 'pending' | 'failed';
  /** "Status not in Jira yet", or why Jira refused it. */
  title: string;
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
      {state === 'failed' ? (
        <Icon name="refused" size="row" />
      ) : (
        <Spinner label={title} quiet />
      )}
    </span>
  );
}
