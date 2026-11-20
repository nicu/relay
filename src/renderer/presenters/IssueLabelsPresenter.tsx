import {
  Avatar,
  Icon,
  PropChip,
  SyncMark,
  type SyncMarkView,
} from '../primitives';
import type { IssueLabelsView } from '../view-models/issuePanel';
import styles from './IssueLabelsPresenter.module.css';

const syncMark = (view: SyncMarkView | undefined, testId: string) =>
  view && (
    <SyncMark testId={testId} state={view.state} title={view.title} size="xs" />
  );

/** The chips under an issue's title (`issueLabelsView`). */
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
      <PropChip
        testId="issue-status"
        dot={{ status: status.kind }}
        title={status.title}
        mark={syncMark(status.mark, 'issue-status-mark')}
        onClick={status.onClick}
      >
        {status.name}
      </PropChip>
      {assignee && (
        <PropChip
          testId="issue-assignee"
          avatar={
            assignee.person && (
              <Avatar
                testId="issue-assignee-avatar"
                name={assignee.person.name}
                src={assignee.person.avatarUrl}
                size="xs"
              />
            )
          }
          title={assignee.title}
          mark={syncMark(assignee.mark, 'issue-assignee-mark')}
          onClick={assignee.onClick}
        >
          {assignee.name}
        </PropChip>
      )}
      {priority && (
        <PropChip
          testId="issue-priority"
          dot={priority.level ? { priority: priority.level } : undefined}
          title={priority.title}
          mark={syncMark(priority.mark, 'issue-priority-mark')}
          onClick={priority.onClick}
        >
          {priority.name}
        </PropChip>
      )}
      {epic && (
        <PropChip
          testId="issue-epic"
          dot={{ epic: epic.tone }}
          title={epic.title}
          mark={syncMark(epic.mark, 'issue-epic-mark')}
          onClick={epic.onClick}
        >
          {epic.name}
        </PropChip>
      )}
      {sprint && (
        <PropChip
          testId="issue-sprint"
          title={sprint.title}
          mark={syncMark(sprint.mark, 'issue-sprint-mark')}
          onClick={sprint.onClick}
        >
          {sprint.name}
        </PropChip>
      )}
      {target && (
        <PropChip
          testId="issue-due-date"
          dot={{ plain: true }}
          title="Due date"
        >
          Target {target}
        </PropChip>
      )}
      {fixVersions.map((version) => (
        <PropChip
          testId={{ id: 'issue-fix-versions', 'data-version': version }}
          key={version}
          title={
            onFixVersion ? `Open ${version}, across projects` : 'Fix version'
          }
          onClick={onFixVersion && (() => onFixVersion(version))}
        >
          {version}
        </PropChip>
      ))}
      {size && (
        <PropChip testId="issue-size" title="Size">
          {size}
        </PropChip>
      )}
      {blockedBy && (
        <PropChip
          testId="issue-blocked-by"
          dot={{ tone: 'bad' }}
          title={blockedBy.title}
          onClick={blockedBy.onClick}
        >
          {blockedBy.text}
        </PropChip>
      )}
      {onLink && (
        <PropChip
          testId="issue-add-link"
          icon="link"
          title="Link to issue"
          onClick={onLink}
        >
          Link
        </PropChip>
      )}
      {onMore && (
        <PropChip
          testId="issue-more-fields"
          title="More fields"
          onClick={onMore}
        >
          <Icon name="more" size="sm" />
        </PropChip>
      )}
    </div>
  );
}
