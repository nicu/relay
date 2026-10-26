import {
  Avatar,
  Label,
  StatePill,
  StatusIcon,
  SyncMark,
  Text,
  Tile,
  type SideRowDrag,
} from '../primitives';
import type { IssueSummaryProps } from './IssueRowPresenter';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueCardPresenter.module.css';

/**
 * One issue as a board card: status and key (a Blocked mark at the end), title,
 * then epic, points, age and assignee.
 */
export function IssueCardPresenter({
  issueKey,
  title,
  status,
  statusName,
  parentKey,
  epic,
  age,
  selected,
  focused,
  keyLink,
  type,
  points,
  assignee,
  statusMark,
  assigneeMark,
  blocked,
  drag,
}: IssueSummaryProps & {
  /** Dragged to another column (its status). */
  drag?: SideRowDrag;
}) {
  return (
    <Tile selected={selected} focused={focused} drag={drag}>
      <span className={styles.top}>
        <StatusIcon kind={status} label={statusName} />
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        {parentKey && <Text variant="count">› {parentKey}</Text>}
        {(statusMark || blocked) && (
          <span className={styles.mark}>
            {statusMark && <SyncMark {...statusMark} />}
            {blocked && (
              <span title={blocked} aria-label={blocked} role="img">
                <StatePill tone="bad" icon="ban" />
              </span>
            )}
          </span>
        )}
      </span>
      <Text variant="cardTitle">{title}</Text>
      {(epic || age || points || assignee || assigneeMark) && (
        <span className={styles.bottom}>
          {epic && <Label tone={epic.tone}>{epic.name}</Label>}
          {points && <Label>{points}</Label>}
          {(age || assignee || assigneeMark) && (
            <span className={styles.age}>
              {age && <Text variant="age">{age}</Text>}
              {assigneeMark && <SyncMark {...assigneeMark} />}
              {assignee && (
                <Avatar
                  name={assignee.name}
                  src={assignee.avatarUrl}
                  size="xs"
                />
              )}
            </span>
          )}
        </span>
      )}
    </Tile>
  );
}
