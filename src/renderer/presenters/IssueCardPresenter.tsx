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
 * then its pill (a standup's `Worked on`), epic, points, age and assignee.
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
  tag,
  drag,
}: IssueSummaryProps & {
  /** Dragged to another column (its status). */
  drag?: SideRowDrag;
}) {
  return (
    <Tile
      testId={{ id: 'issue-card', 'data-issue-key': issueKey }}
      selected={selected}
      focused={focused}
      drag={drag}
    >
      <span className={styles.top}>
        <StatusIcon
          testId="issue-card-status"
          kind={status}
          label={statusName}
        />
        <IssueKeyPresenter
          testId="issue-card-key"
          issueKey={issueKey}
          keyLink={keyLink}
          type={type}
        />
        {parentKey && (
          <Text testId="issue-card-parent" variant="count">
            › {parentKey}
          </Text>
        )}
        {(statusMark || blocked) && (
          <span className={styles.mark}>
            {statusMark && (
              <SyncMark testId="issue-card-status-mark" {...statusMark} />
            )}
            {blocked && (
              <span title={blocked} aria-label={blocked} role="img">
                <StatePill testId="issue-card-blocked" tone="bad" icon="ban" />
              </span>
            )}
          </span>
        )}
      </span>
      <Text testId="issue-card-title" variant="cardTitle">
        {title}
      </Text>
      {(tag || epic || age || points || assignee || assigneeMark) && (
        <span className={styles.bottom}>
          {tag && (
            <StatePill testId="issue-card-tag" tone={tag.tone}>
              {tag.label}
            </StatePill>
          )}
          {epic && (
            <Label testId="issue-card-epic" tone={epic.tone}>
              {epic.name}
            </Label>
          )}
          {points && <Label testId="issue-card-points">{points}</Label>}
          {(age || assignee || assigneeMark) && (
            <span className={styles.age}>
              {age && (
                <Text testId="issue-card-age" variant="age">
                  {age}
                </Text>
              )}
              {assigneeMark && (
                <SyncMark testId="issue-card-assignee-mark" {...assigneeMark} />
              )}
              {assignee && (
                <Avatar
                  testId="issue-card-assignee"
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
