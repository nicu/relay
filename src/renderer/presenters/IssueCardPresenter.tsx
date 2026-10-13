import {
  Avatar,
  BugTag,
  Label,
  PointsTag,
  StatusIcon,
  Text,
  Tile,
} from '../primitives';
import type { IssueSummaryProps } from './IssueRowPresenter';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueCardPresenter.module.css';

/**
 * One issue as a board card: status and key (a Bug tag at the end), title,
 * then what the view shows of epic, points, age and assignee.
 */
export function IssueCardPresenter({
  issueKey,
  title,
  status,
  parentKey,
  epic,
  age,
  selected,
  focused,
  keyLink,
  type,
  bug,
  points,
  assignee,
}: IssueSummaryProps) {
  return (
    <Tile selected={selected} focused={focused}>
      <span className={styles.top}>
        <StatusIcon kind={status} />
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        {parentKey && <Text variant="count">› {parentKey}</Text>}
        {bug && (
          <span className={styles.end}>
            <BugTag />
          </span>
        )}
      </span>
      <Text variant="cardTitle">{title}</Text>
      {(epic || age || points || assignee) && (
        <span className={styles.bottom}>
          {epic && <Label tone={epic.tone}>{epic.name}</Label>}
          {points && <PointsTag points={points} />}
          {(age || assignee) && (
            <span className={styles.end}>
              {age && <Text variant="age">{age}</Text>}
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
