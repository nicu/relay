import { Avatar, Label, StatusIcon, SyncMark, Text, Tile } from '../primitives';
import type { IssueSummaryProps } from './IssueRowPresenter';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueCardPresenter.module.css';

/** One issue as a board card: status and key, title, then epic, points, age and assignee. */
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
  points,
  assignee,
  statusMark,
  assigneeMark,
}: IssueSummaryProps) {
  return (
    <Tile selected={selected} focused={focused}>
      <span className={styles.top}>
        <StatusIcon kind={status} />
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        {parentKey && <Text variant="count">› {parentKey}</Text>}
        {statusMark && (
          <span className={styles.mark}>
            <SyncMark {...statusMark} />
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
