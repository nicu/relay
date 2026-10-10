import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  IssueLink,
  type IssueLinkActions,
  Label,
  ListRow,
  StatusIcon,
  Text,
} from '../primitives';
import styles from './IssueRowPresenter.module.css';

export interface IssueSummaryProps {
  issueKey: string;
  title: string;
  status: StatusKind;
  /** A subtask's parent key, shown as `› KEY`. */
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  /** Time since the last update; hidden when absent. */
  age?: string;
  /** Longest key in the list, in characters, so titles line up. */
  keyChars?: number;
  selected: boolean;
  focused: boolean;
  /** Makes the key a link (click opens, menu on right-click). */
  keyLink?: IssueLinkActions & { href: string };
}

/** One issue as a list row: status, key, title, parent, epic, age. */
export function IssueRowPresenter({
  issueKey,
  title,
  status,
  parentKey,
  epic,
  age,
  keyChars = 0,
  selected,
  focused,
  keyLink,
}: IssueSummaryProps) {
  return (
    <ListRow selected={selected} focused={focused}>
      <StatusIcon kind={status} />
      <span
        className={styles.key}
        style={{
          flexBasis: `max(var(--key-w), calc(${keyChars} * var(--key-char-w)))`,
        }}
      >
        <Text variant="issueKey">
          {keyLink ? (
            <IssueLink issueKey={issueKey} focusable={false} {...keyLink} />
          ) : (
            issueKey
          )}
        </Text>
      </span>
      <span className={styles.title}>
        <Text variant="rowTitle" truncate>
          {title}
        </Text>
        {parentKey && <Text variant="count">› {parentKey}</Text>}
      </span>
      <span className={styles.fill} />
      {epic && (
        <span className={styles.epic}>
          <Label tone={epic.tone}>{epic.name}</Label>
        </span>
      )}
      {age && (
        <span className={styles.age}>
          <Text variant="age">{age}</Text>
        </span>
      )}
    </ListRow>
  );
}
