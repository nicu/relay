import {
  Button,
  IssueLink,
  IssueTypeIcon,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import { isIssueKey } from './LinkedTextPresenter';
import type { IssueTypeView } from '../view/issueShape';
import styles from './InboxEmptyPresenter.module.css';

interface InboxEmptyPresenterProps {
  snoozedCount: number;
  /** Cleared since midnight: `label` is an issue key, or `Worklog`. */
  cleared: { id: string; label: string; type?: IssueTypeView; text: string }[];
  /** Turns cleared keys into issue links. */
  linkFor?: (key: string) => IssueLinkActions & { href: string };
  onOpenMyWork: () => void;
}

/** "Nothing needs you", what was cleared today, and the way to My work. */
export function InboxEmptyPresenter({
  snoozedCount,
  cleared,
  linkFor,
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
      {cleared.length > 0 && (
        <div className={styles.log}>
          <span className={styles.logHeading}>
            <Text variant="sideHeading">Cleared today</Text>
          </span>
          {cleared.map((item) => (
            <span key={item.id} className={styles.logRow}>
              <span className={styles.logKey}>
                {item.type && (
                  <IssueTypeIcon
                    kind={item.type.kind}
                    label={item.type.name}
                    size="sm"
                  />
                )}
                <Text variant="issueKey">
                  {linkFor && isIssueKey(item.label) ? (
                    <IssueLink issueKey={item.label} {...linkFor(item.label)} />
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
          ))}
        </div>
      )}
      <span className={styles.action}>
        <Button onClick={onOpenMyWork}>Open My work</Button>
      </span>
    </div>
  );
}
