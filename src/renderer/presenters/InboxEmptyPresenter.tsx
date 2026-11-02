import type { ReactNode } from 'react';
import {
  IssueLink,
  IssueTypeIcon,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { MessagePresenter } from './MessagePresenter';
import styles from './InboxEmptyPresenter.module.css';

/** One item cleared today: `label` is an issue key, or `Worklog`. */
export interface ClearedView {
  id: string;
  label: string;
  type?: IssueTypeView;
  text: string;
}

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

/** `▢ ONE-12  Marked done  ✓`: an item cleared today. */
export function ClearedRowPresenter({
  item,
  keyLink,
}: {
  item: ClearedView;
  /** `label` is an issue key: it links to the issue. */
  keyLink?: IssueLinkActions & { href: string };
}) {
  return (
    <span
      data-testid="cleared-row"
      data-item-id={item.id}
      className={styles.logRow}
    >
      <span className={styles.logKey}>
        {item.type && (
          <IssueTypeIcon
            testId="cleared-row-type"
            kind={item.type.kind}
            label={item.type.name}
          />
        )}
        <Text testId="cleared-row-key" variant="issueKey">
          {keyLink ? (
            <IssueLink
              testId="cleared-row-key-link"
              issueKey={item.label}
              focusable={false}
              {...keyLink}
            />
          ) : (
            item.label
          )}
        </Text>
      </span>
      <span className={styles.logText}>
        <Text testId="cleared-row-text" variant="detailMuted" truncate>
          {item.text}
        </Text>
      </span>
      <ToneIcon name="check" tone="ok" size="sm" />
    </span>
  );
}
