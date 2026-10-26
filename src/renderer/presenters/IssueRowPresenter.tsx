import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  type IssueLinkActions,
  Avatar,
  Label,
  ListRow,
  PullRequestLink,
  StatePill,
  StatusIcon,
  SyncMark,
  Text,
  type SyncMarkView,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueRowPresenter.module.css';

export interface IssueSummaryProps {
  issueKey: string;
  title: string;
  status: StatusKind;
  /** Jira's name for its status, the status icon's tooltip. */
  statusName?: string;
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
  /** Its pull request (`#1493`), when known. */
  pullRequest?: string;
  /** Story points, as written. */
  points?: string;
  assignee?: { name: string; avatarUrl?: string };
  /** A status or assignee change not in Jira yet: marked where that shows. */
  statusMark?: SyncMarkView;
  assigneeMark?: SyncMarkView;
  /** It's blocked: a `Blocked` pill, this its tooltip (`Blocked by ONE-12`). */
  blocked?: string;
}

/**
 * One issue as a list row: status, key, title, parent, Blocked, then the
 * epic, PR, points, assignee and age it has.
 */
export function IssueRowPresenter({
  issueKey,
  title,
  status,
  statusName,
  parentKey,
  epic,
  age,
  keyChars = 0,
  selected,
  focused,
  keyLink,
  type,
  pullRequest,
  points,
  assignee,
  statusMark,
  assigneeMark,
  blocked,
}: IssueSummaryProps) {
  return (
    <ListRow selected={selected} focused={focused}>
      <StatusIcon kind={status} label={statusName} />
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
      {statusMark && <SyncMark {...statusMark} />}
      <span className={styles.title}>
        <Text variant="rowTitle" truncate>
          {title}
        </Text>
        {parentKey && <Text variant="count">› {parentKey}</Text>}
      </span>
      {blocked && (
        <span className={styles.blocked} title={blocked}>
          <StatePill tone="bad" icon="ban">
            Blocked
          </StatePill>
        </span>
      )}
      <span className={styles.fill} />
      {epic && (
        <span className={styles.epic}>
          <Label tone={epic.tone}>{epic.name}</Label>
        </span>
      )}
      {pullRequest && <PullRequestLink label={pullRequest} focusable={false} />}
      {points && <Label>{points}</Label>}
      {assigneeMark && <SyncMark {...assigneeMark} />}
      {assignee && (
        <Avatar name={assignee.name} src={assignee.avatarUrl} size="sm" />
      )}
      {age && (
        <span className={styles.age}>
          <Text variant="age">{age}</Text>
        </span>
      )}
    </ListRow>
  );
}
