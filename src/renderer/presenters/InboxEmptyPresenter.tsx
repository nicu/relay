import type { ReactNode } from 'react';
import { Text, ToneIcon } from '../primitives';
import { MessagePresenter } from './MessagePresenter';
import styles from './InboxEmptyPresenter.module.css';

interface InboxEmptyPresenterProps {
  /** What will show up here, and how much is snoozed. */
  detail: string;
  /** Cleared since midnight, a (virtual) list of `ClearedRowPresenter`s. */
  cleared?: ReactNode;
  onOpenMyWork: () => void;
}

/** Inbox's empty note, what was cleared today, and the way to My work. */
export function InboxEmptyPresenter({
  detail,
  cleared,
  onOpenMyWork,
}: InboxEmptyPresenterProps) {
  return (
    <MessagePresenter
      testId="inbox-empty"
      icon={<ToneIcon name="inbox-clear" tone="faint" size="hero" />}
      title="Nothing needs you"
      detail={detail}
      action={{
        label: 'Open My work',
        testId: 'inbox-empty-open-my-work',
        onClick: onOpenMyWork,
      }}
    >
      {cleared && (
        <div data-testid="inbox-empty-cleared" className={styles.log}>
          <span className={styles.logHeading}>
            <Text testId="inbox-empty-cleared-title" variant="sideHeading">
              Cleared today
            </Text>
          </span>
          {cleared}
        </div>
      )}
    </MessagePresenter>
  );
}
