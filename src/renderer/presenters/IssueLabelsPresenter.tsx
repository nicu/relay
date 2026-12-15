import {
  Avatar,
  Chip,
  Icon,
  PropDotMark,
  SyncMark,
  type SyncMarkView,
} from '../primitives';
import type { IssueLabelsView } from '../view-models/issuePanel';
import styles from './IssueLabelsPresenter.module.css';
import { StatusActionsPresenter } from './StatusActionsPresenter';

const syncMark = (view: SyncMarkView | undefined, testId: string) =>
  view && <SyncMark testId={testId} state={view.state} title={view.title} />;

/**
 * An issue's status, the first chip; the issue header's too. Opens the
 * status menu when it can change. Plugins' buttons follow it.
 */
export function StatusChipPresenter({
  status,
}: {
  status: IssueLabelsView['status'];
}) {
  const chip = (
    <Chip
      variant="outlined"
      lead={<PropDotMark dot={{ status: status.kind }} />}
      testId="issue-status"
      title={status.title}
      mark={syncMark(status.mark, 'issue-status-mark')}
      onClick={status.onClick}
    >
      {status.name}
    </Chip>
  );
  if (!status.actions?.length) return chip;
  return (
    <span className={styles.status}>
      {chip}
      <StatusActionsPresenter actions={status.actions} />
    </span>
  );
}

/** Who has the issue (`You`, `Unassigned`): a chip, the issue header's too. */
export function AssigneeChipPresenter({
  assignee,
}: {
  assignee: NonNullable<IssueLabelsView['assignee']>;
}) {
  return (
    <Chip
      variant="outlined"
      lead={
        assignee.person && (
          <Avatar
            testId="issue-assignee-avatar"
            name={assignee.person.name}
            src={assignee.person.avatarUrl}
            size="xs"
          />
        )
      }
      testId="issue-assignee"
      title={assignee.title}
      mark={syncMark(assignee.mark, 'issue-assignee-mark')}
      onClick={assignee.onClick}
    >
      {assignee.name}
    </Chip>
  );
}

/** The chips under an issue's title (`issueLabelsView`), status first. */
export function IssueLabelsPresenter({
  view: {
    status,
    assignee,
    priority,
    epic,
    sprint,
    target,
    fixVersions,
    size,
    blockedBy,
    onLink,
    onMore,
    onFixVersion,
  },
}: {
  view: IssueLabelsView;
}) {
  return (
    <div className={styles.labels}>
      <StatusChipPresenter status={status} />
      {assignee && <AssigneeChipPresenter assignee={assignee} />}
      {priority && (
        <Chip
          variant="outlined"
          lead={
            priority.level && <PropDotMark dot={{ priority: priority.level }} />
          }
          testId="issue-priority"

          title={priority.title}
          mark={syncMark(priority.mark, 'issue-priority-mark')}
          onClick={priority.onClick}
        >
          {priority.name}
        </Chip>
      )}
      {epic && (
        <Chip
          variant="outlined"
          lead={<PropDotMark dot={{ epic: epic.tone }} />}
          testId="issue-epic"

          title={epic.title}
          onPreview={epic.onPreview}
          mark={syncMark(epic.mark, 'issue-epic-mark')}
          onClick={epic.onClick}
        >
          {epic.name}
        </Chip>
      )}
      {sprint && (
        <Chip
          variant="outlined"
          testId="issue-sprint"
          title={sprint.title}
          mark={syncMark(sprint.mark, 'issue-sprint-mark')}
          onClick={sprint.onClick}
        >
          {sprint.name}
        </Chip>
      )}
      {target && (
        <Chip
          variant="outlined"
          lead={<PropDotMark dot={{ plain: true }} />}
          testId="issue-due-date"

          title="Due date"
        >
          Target {target}
        </Chip>
      )}
      {fixVersions.map((version) => (
        <Chip
          variant="outlined"
          testId={{ id: 'issue-fix-versions', 'data-version': version }}
          key={version}
          title={
            onFixVersion ? `Open ${version}, across projects` : 'Fix version'
          }
          onClick={onFixVersion && (() => onFixVersion(version))}
        >
          {version}
        </Chip>
      ))}
      {size && (
        <Chip variant="outlined" testId="issue-size" title="Size">
          {size}
        </Chip>
      )}
      {blockedBy && (
        <Chip
          variant="outlined"
          lead={<PropDotMark dot={{ tone: 'bad' }} />}
          testId="issue-blocked-by"

          title={blockedBy.title}
          onClick={blockedBy.onClick}
        >
          {blockedBy.text}
        </Chip>
      )}
      {onLink && (
        <Chip
          variant="outlined"
          lead={<Icon name="link" size="sm" />}
          testId="issue-add-link"

          title="Link to issue"
          onClick={onLink}
        >
          Link
        </Chip>
      )}
      {onMore && (
        <Chip
          variant="outlined"
          testId="issue-more-fields"
          title="More fields"
          onClick={onMore}
        >
          <Icon name="more" size="sm" />
        </Chip>
      )}
    </div>
  );
}
