import {
  ListRow,
  Text,
  ToneIcon,
  type IconName,
  type IconTone,
  type IssueLinkActions,
} from '../primitives';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './ErrorRowPresenter.module.css';

/**
 * One error in the Errors page's list: its source's icon (red while it
 * still fails), the issue it was about, what Jira or the app said, its
 * source, and how long ago.
 */
export function ErrorRowPresenter({
  icon,
  tone,
  issueKey,
  keyLink,
  message,
  source,
  age,
  when,
  resolved,
  selected,
  focused,
}: {
  icon: IconName;
  tone: IconTone;
  issueKey: string | null;
  keyLink?: IssueLinkActions & { href: string };
  message: string;
  /** `Sync`, `Jira refusal ×3`. */
  source: string;
  /** `5m`. */
  age: string;
  /** The full time, on hover. */
  when: string;
  resolved: boolean;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow
      testId={{
        id: 'error-row',
        'data-resolved': String(resolved),
        ...(issueKey ? { 'data-issue-key': issueKey } : {}),
      }}
      selected={selected}
      focused={focused}
      dim={resolved}
    >
      <ToneIcon name={icon} tone={tone} size="sm" />
      {issueKey && (
        <IssueKeyPresenter
          testId="error-row-key"
          issueKey={issueKey}
          keyLink={keyLink}
        />
      )}
      <span className={styles.message}>
        <Text testId="error-row-message" variant="rowTitle" truncate>
          {message}
        </Text>
      </span>
      <Text testId="error-row-source" variant="meta">
        {source}
      </Text>
      <span title={when}>
        <Text testId="error-row-age" variant="age">
          {age}
        </Text>
      </span>
    </ListRow>
  );
}
