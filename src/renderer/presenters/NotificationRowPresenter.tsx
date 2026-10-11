import {
  IssueLink,
  ListRow,
  Text,
  ToneIcon,
  type IssueLinkActions,
} from '../primitives';
import styles from './NotificationRowPresenter.module.css';

interface NotificationRowPresenterProps {
  /** `14:05`, on the first entry of a batch only. */
  time?: string;
  title: string;
  body?: string;
  issueKey?: string;
  keyLink?: IssueLinkActions & { href: string };
  /** The rule that notified. */
  ruleName?: string;
  selected: boolean;
  focused: boolean;
}

/** One desktop notification: when, what it said, its issue and its rule. */
export function NotificationRowPresenter({
  time,
  title,
  body,
  issueKey,
  keyLink,
  ruleName,
  selected,
  focused,
}: NotificationRowPresenterProps) {
  return (
    <ListRow tone="entry" selected={selected} focused={focused}>
      <span className={styles.time}>
        {time && <Text variant="age">{time}</Text>}
      </span>
      <span className={styles.icon}>
        <ToneIcon name="inbox" tone="faint" size="sm" />
      </span>
      <span className={styles.body}>
        <Text variant="entryTitle" truncate>
          {title}
        </Text>
        {body && (
          <Text variant="entryText" truncate>
            {body}
          </Text>
        )}
        {(issueKey || ruleName) && (
          <span className={styles.meta}>
            {issueKey && (
              <Text variant="issueKey">
                {keyLink ? (
                  <IssueLink
                    issueKey={issueKey}
                    focusable={false}
                    {...keyLink}
                  />
                ) : (
                  issueKey
                )}
              </Text>
            )}
            {ruleName && (
              <Text variant="age" truncate>
                Rule: {ruleName}
              </Text>
            )}
          </span>
        )}
      </span>
    </ListRow>
  );
}
