import type { EpicTone, StatusKind } from '../../shared/workflow';
import { Avatar, PropChip, type PriorityLevel } from '../primitives';
import styles from './IssueLabelsPresenter.module.css';

interface IssueLabelsPresenterProps {
  status?: { kind: StatusKind; name: string };
  /** `isMe` reads "You". */
  assignee?: { name: string; avatarUrl?: string; isMe: boolean };
  /** `level` colours the dot; a custom priority has none. */
  priority?: { name: string; level?: PriorityLevel };
  epic?: { name: string; tone: EpicTone };
  sprint?: string;
}

/** The chips under an issue's title; the ones without a value are left out. */
export function IssueLabelsPresenter({
  status,
  assignee,
  priority,
  epic,
  sprint,
}: IssueLabelsPresenterProps) {
  if (!status && !assignee && !priority && !epic && !sprint) return null;
  const assigneeName = assignee?.isMe ? 'You' : assignee?.name;
  return (
    <div className={styles.labels}>
      {status && (
        <PropChip dot={{ status: status.kind }} title="Status">
          {status.name}
        </PropChip>
      )}
      {assignee && assigneeName && (
        <PropChip
          avatar={
            <Avatar name={assignee.name} src={assignee.avatarUrl} size="xs" />
          }
          title={assignee.isMe ? `Assignee: ${assignee.name}` : 'Assignee'}
        >
          {assigneeName}
        </PropChip>
      )}
      {priority && (
        <PropChip
          dot={priority.level ? { priority: priority.level } : undefined}
          title="Priority"
        >
          {priority.name}
        </PropChip>
      )}
      {epic && (
        <PropChip dot={{ epic: epic.tone }} title="Epic">
          {epic.name}
        </PropChip>
      )}
      {sprint && <PropChip title="Sprint">{sprint}</PropChip>}
    </div>
  );
}
