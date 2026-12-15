import {
  Avatar,
  Chip,
  Dot,
  type SideRowDrag,
  StatePill,
  StatusIcon,
  SyncMark,
  Text,
  Tile,
} from '../primitives';
import type { IssueSummaryProps } from './IssueRowPresenter';
import { IssueDateAndPriorityPresenter } from './IssueDateAndPriorityPresenter';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueCardPresenter.module.css';

/**
 * One issue as a board card: status and key (a Blocked mark at the end), title,
 * then its pill (a standup's `Worked on`), epic, points, due date, priority,
 * age and assignee.
 */
export function IssueCardPresenter({
  issueKey,
  title,
  status,
  statusName,
  parentKey,
  epic,
  epicPreview,
  age,
  selected,
  focused,
  keyLink,
  type,
  points,
  due,
  priority,
  assignee,
  statusMark,
  assigneeMark,
  blocked,
  blocking,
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
        {(statusMark || blocked || blocking) && (
          <span className={styles.mark}>
            {statusMark && (
              <SyncMark testId="issue-card-status-mark" {...statusMark} />
            )}
            {blocked && (
              <span title={blocked} aria-label={blocked} role="img">
                <StatePill testId="issue-card-blocked" tone="bad" icon="ban" />
              </span>
            )}
            {blocking && (
              <span
                title={blocking.title}
                aria-label={blocking.title}
                role="img"
              >
                <StatePill
                  testId="issue-card-blocking"
                  tone="bad"
                  icon="warning"
                />
              </span>
            )}
          </span>
        )}
      </span>
      <Text testId="issue-card-title" variant="cardTitle">
        {title}
      </Text>
      {(tag ||
        epic ||
        age ||
        points ||
        due ||
        priority ||
        assignee ||
        assigneeMark) && (
        <span className={styles.bottom}>
          {tag && (
            <span className={styles.shrinks} title={tag.title ?? tag.label}>
              <StatePill testId="issue-card-tag" tone={tag.tone}>
                {tag.label}
              </StatePill>
            </span>
          )}
          {epic && (
            // Gives way to the age and assignee, its name ellipsized: the
            // whole of it in its preview, or a tooltip without one.
            <span
              className={styles.shrinks}
              data-tooltip={epicPreview ? undefined : epic.name}
            >
              <Chip
                variant="outlined"
                shape="pill"
                size="sm"
                lead={<Dot tone={epic.tone} size="swatch" />}
                testId="issue-card-epic"
                onPreview={epicPreview}
              >
                {epic.name}
              </Chip>
            </span>
          )}
          {points && (
            <Chip
              variant="outlined"
              shape="pill"
              size="sm"
              testId="issue-card-points"
            >
              {points}
            </Chip>
          )}
          <IssueDateAndPriorityPresenter
            due={due}
            priority={priority}
            testIdPrefix="issue-card"
          />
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
