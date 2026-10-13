import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  type IssueLinkActions,
  Label,
  ListRow,
  StatusIcon,
  Text,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';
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
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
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
  type,
}: IssueSummaryProps) {
  return (
    <ListRow selected={selected} focused={focused}>
      <StatusIcon kind={status} />
      <span
        className={styles.key}
        style={{
          flexBasis: type
            ? `calc(max(var(--key-w), calc(${keyChars} * var(--key-char-w))) + var(--icon-row) + var(--sp-4))`
            : `max(var(--key-w), calc(${keyChars} * var(--key-char-w)))`,
        }}
      >
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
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
