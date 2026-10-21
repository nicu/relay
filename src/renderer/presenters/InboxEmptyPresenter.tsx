import type { ReactNode } from 'react';
import { isIssueKey } from '../../shared/issue-key';
import {
  Button,
  IssueLink,
  IssueTypeIcon,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './InboxEmptyPresenter.module.css';

/** One item cleared today: `label` is an issue key, or `Worklog`. */
export interface ClearedView {
  id: string;
  label: string;
  type?: IssueTypeView;
  text: string;
}

interface InboxEmptyPresenterProps {
  snoozedCount: number;
  /** Cleared since midnight, a (virtual) list of `ClearedRowPresenter`s. */
  cleared?: ReactNode;
  onOpenMyWork: () => void;
}

/** "Nothing needs you", what was cleared today, and the way to My work. */
export function InboxEmptyPresenter({
  snoozedCount,
  cleared,
  onOpenMyWork,
}: InboxEmptyPresenterProps) {
  return (
    <div className={styles.empty}>
      <ToneIcon name="inbox-clear" tone="faint" size="hero" />
      <Text variant="subtitle">Nothing needs you</Text>
      <Text variant="meta">
        New status changes, comments and checks will show up here.
        {snoozedCount > 0 && ` ${snoozedCount} snoozed.`}
      </Text>
      {cleared && (
        <div className={styles.log}>
          <span className={styles.logHeading}>
            <Text variant="sideHeading">Cleared today</Text>
          </span>
          {cleared}
        </div>
      )}
      <span className={styles.action}>
        <Button onClick={onOpenMyWork}>Open My work</Button>
      </span>
    </div>
  );
}

/** `▢ ONE-12  Marked done  ✓`: an item cleared today. */
export function ClearedRowPresenter({
  item,
  linkFor,
}: {
  item: ClearedView;
  /** Turns cleared keys into issue links. */
  linkFor?: (key: string) => IssueLinkActions & { href: string };
}) {
  return (
    <span className={styles.logRow}>
      <span className={styles.logKey}>
        {item.type && (
          <IssueTypeIcon kind={item.type.kind} label={item.type.name} />
        )}
        <Text variant="issueKey">
          {linkFor && isIssueKey(item.label) ? (
            <IssueLink
              issueKey={item.label}
              focusable={false}
              {...linkFor(item.label)}
            />
          ) : (
            item.label
          )}
        </Text>
      </span>
      <span className={styles.logText}>
        <Text variant="detailMuted" truncate>
          {item.text}
        </Text>
      </span>
      <ToneIcon name="check" tone="ok" size="sm" />
    </span>
  );
}
