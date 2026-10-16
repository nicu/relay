import type { EpicTone, StatusKind } from '../../shared/workflow';
import type { ReactNode } from 'react';
import {
  Avatar,
  Pressable,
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
  /** Set where the status can change: the chip opens the status menu. */
  onStatus?: () => void;
  /** Set where the assignee can change: the chip (or "Unassigned") opens its menu. */
  onAssignee?: () => void;
  /** A status or assignee change not in Jira yet, or refused (and why). */
  statusSync?: SyncMarkView;
  assigneeSync?: SyncMarkView;
}

const syncMark = (view?: SyncMarkView) =>
  view && <SyncMark state={view.state} title={view.title} size="xs" />;

/** A chip that opens something when it can; a plain chip otherwise. */
const pressable = (chip: ReactNode, title: string, onClick?: () => void) =>
  onClick ? (
    <Pressable title={title} onClick={onClick}>
      {chip}
    </Pressable>
  ) : (
    chip
  );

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
  onStatus,
  onAssignee,
  statusSync,
  assigneeSync,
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
    !size
  )
    return null;
  const assigneeName = assignee?.isMe ? 'You' : assignee?.name;
  return (
    <div className={styles.labels}>
      {status &&
        pressable(
          <PropChip
            dot={{ status: status.kind }}
            title="Status"
            mark={syncMark(statusSync)}
          >
            {status.name}
          </PropChip>,
          'Change status',
          onStatus,
        )}
      {assignee && assigneeName
        ? pressable(
            <PropChip
              avatar={
                <Avatar
                  name={assignee.name}
                  src={assignee.avatarUrl}
                  size="xs"
                />
              }
              title={
                assignee.isMe
                  ? `${assigneeRole}: ${assignee.name}`
                  : assigneeRole
              }
              mark={syncMark(assigneeSync)}
            >
              {assigneeName}
            </PropChip>,
            `Change ${assigneeRole.toLowerCase()}`,
            onAssignee,
          )
        : onAssignee &&
          pressable(
            <PropChip title={assigneeRole} mark={syncMark(assigneeSync)}>
              Unassigned
            </PropChip>,
            `Change ${assigneeRole.toLowerCase()}`,
            onAssignee,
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
      {size && <PropChip title="Size">{size}</PropChip>}
    </div>
  );
}
