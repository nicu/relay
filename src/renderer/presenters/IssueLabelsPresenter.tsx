import type { EpicTone, StatusKind } from '../../shared/workflow';
import { Avatar, PropChip, Skeleton, type PriorityLevel } from '../primitives';
import styles from './IssueLabelsPresenter.module.css';

interface IssueLabelsPresenterProps {
  status?: { kind: StatusKind; name: string };
  /** `isMe` reads "You". */
  assignee?: { name: string; avatarUrl?: string; isMe: boolean };
  /** What the assignee is called here ("Lead" on an epic); "Assignee". */
  assigneeRole?: string;
  /** `level` colours the dot; a custom priority has none. */
  priority?: { name: string; level?: PriorityLevel };
  epic?: { name: string; tone: EpicTone };
  sprint?: string;
  /** The due day, shown as a target (`Target 14 Nov`, an epic's). */
  target?: string;
  fixVersions?: string[];
  /** How big it is (`10 issues · 27 pts`, an epic's). */
  size?: string;
  /**
   * Chips still coming from Jira, as placeholders (each one's share of the
   * row's width): an epic's size before its issues are fetched.
   */
  pending?: number[];
}

/** The chips under an issue's title; the ones without a value are left out. */
export function IssueLabelsPresenter({
  status,
  assignee,
  assigneeRole = 'Assignee',
  priority,
  epic,
  sprint,
  target,
  fixVersions = [],
  size,
  pending = [],
}: IssueLabelsPresenterProps) {
  if (
    !status &&
    !assignee &&
    !priority &&
    !epic &&
    !sprint &&
    !target &&
    fixVersions.length === 0 &&
    !size &&
    pending.length === 0
  )
    return null;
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
          title={
            assignee.isMe ? `${assigneeRole}: ${assignee.name}` : assigneeRole
          }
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
      {target && (
        <PropChip dot={{ plain: true }} title="Due date">
          Target {target}
        </PropChip>
      )}
      {fixVersions.map((version) => (
        <PropChip key={version} title="Fix version">
          {version}
        </PropChip>
      ))}
      {size && <PropChip>{size}</PropChip>}
      {pending.map((width, index) => (
        <Skeleton key={index} width={width} />
      ))}
    </div>
  );
}
