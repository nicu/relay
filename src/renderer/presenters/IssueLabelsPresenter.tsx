import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  Avatar,
  Icon,
  PropChip,
  SyncMark,
  type PriorityLevel,
  type SyncMarkView,
} from '../primitives';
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
   * What blocks it and isn't done (its first key, how many more, and the
   * tooltip naming them all): `● Blocked by ONE-12 +1`.
   */
  blockedBy?: { key: string; more: number; title: string };
  /** Opens what blocks it. */
  onBlockedBy?: () => void;
  /** Set where the status can change: the chip opens the status menu. */
  onStatus?: () => void;
  /** Set where the assignee can change: the chip (or "Unassigned") opens its menu. */
  onAssignee?: () => void;
  /** Set where the priority can change: the chip opens the priority menu. */
  onPriority?: () => void;
  /** Set where the epic can change: the chip opens the epic menu. */
  onEpic?: () => void;
  /** Set where the sprint can change: the chip opens the sprint menu. */
  onSprint?: () => void;
  /** Set where links can be added: a chip opens the relations to pick from. */
  onLink?: () => void;
  /** Set where the issue's other fields show: a last chip opens their menu. */
  onMore?: () => void;
  /** A change not in Jira yet, or refused (and why). */
  statusSync?: SyncMarkView;
  assigneeSync?: SyncMarkView;
  prioritySync?: SyncMarkView;
  epicSync?: SyncMarkView;
  sprintSync?: SyncMarkView;
}

const syncMark = (view?: SyncMarkView) =>
  view && <SyncMark state={view.state} title={view.title} size="xs" />;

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
  blockedBy,
  onBlockedBy,
  onStatus,
  onAssignee,
  statusSync,
  assigneeSync,
  onPriority,
  onEpic,
  onSprint,
  onLink,
  onMore,
  prioritySync,
  epicSync,
  sprintSync,
}: IssueLabelsPresenterProps) {
  if (
    !status &&
    !assignee &&
    !onAssignee &&
    !priority &&
    !epic &&
    !sprint &&
    !target &&
    fixVersions.length === 0 &&
    !size &&
    !blockedBy &&
    !onLink &&
    !onMore
  )
    return null;
  const assigneeName = assignee?.isMe ? 'You' : assignee?.name;
  return (
    <div className={styles.labels}>
      {status && (
        <PropChip
          dot={{ status: status.kind }}
          title={onStatus ? 'Change status' : 'Status'}
          mark={syncMark(statusSync)}
          onClick={onStatus}
        >
          {status.name}
        </PropChip>
      )}
      {assignee && assigneeName ? (
        <PropChip
          avatar={
            <Avatar name={assignee.name} src={assignee.avatarUrl} size="xs" />
          }
          title={
            onAssignee
              ? `Change ${assigneeRole.toLowerCase()}`
              : assignee.isMe
                ? `${assigneeRole}: ${assignee.name}`
                : assigneeRole
          }
          mark={syncMark(assigneeSync)}
          onClick={onAssignee}
        >
          {assigneeName}
        </PropChip>
      ) : (
        onAssignee && (
          <PropChip
            title={`Change ${assigneeRole.toLowerCase()}`}
            mark={syncMark(assigneeSync)}
            onClick={onAssignee}
          >
            Unassigned
          </PropChip>
        )
      )}
      {priority && (
        <PropChip
          dot={priority.level ? { priority: priority.level } : undefined}
          title={onPriority ? 'Change priority' : 'Priority'}
          mark={syncMark(prioritySync)}
          onClick={onPriority}
        >
          {priority.name}
        </PropChip>
      )}
      {epic && (
        <PropChip
          dot={{ epic: epic.tone }}
          title={onEpic ? 'Change epic' : 'Epic'}
          mark={syncMark(epicSync)}
          onClick={onEpic}
        >
          {epic.name}
        </PropChip>
      )}
      {sprint && (
        <PropChip
          title={onSprint ? 'Change sprint' : 'Sprint'}
          mark={syncMark(sprintSync)}
          onClick={onSprint}
        >
          {sprint}
        </PropChip>
      )}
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
      {size && <PropChip title="Size">{size}</PropChip>}
      {blockedBy && (
        <PropChip
          dot={{ tone: 'bad' }}
          title={blockedBy.title}
          onClick={onBlockedBy}
        >
          Blocked by {blockedBy.key}
          {blockedBy.more > 0 && ` +${blockedBy.more}`}
        </PropChip>
      )}
      {onLink && (
        <PropChip icon="link" title="Link to issue" onClick={onLink}>
          Link
        </PropChip>
      )}
      {onMore && (
        <PropChip title="More fields" onClick={onMore}>
          <Icon name="more" size="sm" />
        </PropChip>
      )}
    </div>
  );
}
