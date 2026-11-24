import type { InboxIssue } from '../../shared/data/inbox';
import { openBlockers } from '../../shared/issue-relations';
import { epicView, priorityLevel, statusView } from '../../shared/workflow';
import { runCommand } from '../hooks/useCommands';
import type { IssuePanel } from '../hooks/useIssuePanel';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { issueLabelsView } from '../view-models/issuePanel';
import { syncMarkView } from '../view-models/syncStatus';

/**
 * The chips under an issue's title. Each opens its field's menu, once the
 * details are in and the site can change it.
 */
export function IssueLabelsContainer({
  issueKey,
  issue,
  data,
}: {
  issueKey: string;
  issue: InboxIssue;
  data: IssuePanel['data'];
}) {
  const change = (
    command:
      | 'issues.changeStatus'
      | 'issues.changeAssignee'
      | 'issues.changePriority'
      | 'issues.changeEpic'
      | 'issues.changeSprint'
      | 'issues.addRelation'
      | 'issues.showFields',
    allowed: unknown = data,
  ) =>
    allowed ? () => void runCommand(command, { key: issueKey }) : undefined;
  // What blocks it and isn't done: the chip opens the first.
  const blockers = data ? openBlockers(data.related) : [];
  const { epic } = issue;
  return (
    <IssueLabelsPresenter
      view={issueLabelsView({
        status: statusView(issue.status),
        assignee: data?.assignee,
        priority: data?.priority
          ? { name: data.priority, level: priorityLevel(data.priority) }
          : undefined,
        epic: epic ? epicView(epic) : undefined,
        sprint: data?.sprint,
        blockers,
        onBlockedBy:
          blockers[0] &&
          (() => void runCommand('issues.open', { key: blockers[0].key })),
        onStatus: change('issues.changeStatus'),
        onAssignee: change('issues.changeAssignee'),
        onPriority: change(
          'issues.changePriority',
          data && data.priorityChoices.length > 0,
        ),
        onEpic: change(
          'issues.changeEpic',
          data && data.epicChoices.length > 0,
        ),
        onSprint: change('issues.changeSprint', data?.canSprint),
        onLink: change('issues.addRelation'),
        onMore: change('issues.showFields'),
        sprintSync: syncMarkView('sprint', data?.pendingFields.fields.sprint),
        prioritySync: syncMarkView(
          'priority',
          data?.pendingFields.fields.priority,
        ),
        epicSync: syncMarkView('epic', data?.pendingFields.fields.epic),
        statusSync: syncMarkView('status', data?.pendingFields.status),
        assigneeSync: syncMarkView('assignee', data?.pendingFields.assignee),
      })}
    />
  );
}
