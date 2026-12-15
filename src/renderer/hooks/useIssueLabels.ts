import type { InboxIssue } from '../../shared/data/inbox';
import type { IssueDetails } from '../../shared/data/issue-models';
import { openBlockers } from '../../shared/issue-relations';
import { epicView, priorityLevel, statusView } from '../../shared/workflow';
import {
  issueLabelsView,
  type IssueLabelsView,
} from '../view-models/issuePanel';
import { fieldChanges } from '../view-models/issueRail';
import { syncMarkView } from '../view-models/syncStatus';
import { issueKeyProject } from '../../shared/issue-key';
import { previewIssue } from './useIssuePreview';
import { useStore } from './useStore';
import { runCommand, useCommandOffered } from './useCommands';
import { useStatusActions } from './useStatusActions';

/**
 * An issue's chips, shaped once (`issueLabelsView`) for every place that
 * draws them: the row under an issue's title (at both sizes), the
 * hover preview, an epic's page. A fix version's chip opens its release;
 * resting on the epic's previews the epic.
 * Each opens its field's menu once the
 * details are in, by the rail's rule (`fieldChanges`: not a field the
 * issue's edit screen turns down); none before the issue is known.
 */
export function useIssueLabels(
  issueKey: string,
  issue: InboxIssue | undefined,
  data: IssueDetails | null | undefined,
  /** The issue ⌘K acts on: its plugins' status commands are offered there. */
  { palette = false }: { palette?: boolean } = {},
): IssueLabelsView | undefined {
  const { offScreen } = useStore('jira.siteFields');
  // A fix version links to its release only while Releases is on.
  const releasesOn = useCommandOffered('releases.open');
  const statusActions = useStatusActions(
    issue && { key: issueKey, status: issue.status },
    { palette },
  );
  if (!issue) return undefined;
  const can = data
    ? fieldChanges(data, offScreen[issueKeyProject(issueKey)])
    : undefined;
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
  return issueLabelsView({
    status: statusView(issue.status),
    assignee: data?.assignee,
    priority: data?.priority
      ? { name: data.priority, level: priorityLevel(data.priority) }
      : undefined,
    epic: epic
      ? {
          ...epicView(epic),
          onPreview: (element: Element | null) =>
            previewIssue(epic.key, element),
        }
      : undefined,
    sprint: data?.sprint,
    fixVersions: data?.fixVersions,
    onFixVersion: releasesOn
      ? (name) => void runCommand('releases.open', { name })
      : undefined,
    blockers,
    onBlockedBy:
      blockers[0] &&
      (() => void runCommand('issues.open', { key: blockers[0].key })),
    onStatus: change('issues.changeStatus', can?.status),
    onAssignee: change('issues.changeAssignee', can?.assignee),
    onPriority: change(
      'issues.changePriority',
      can?.priority && data && data.priorityChoices.length > 0,
    ),
    onEpic: change('issues.changeEpic', can?.epic),
    onSprint: change('issues.changeSprint', can?.sprint),
    onLink: change('issues.addRelation'),
    onMore: change('issues.showFields'),
    sprintSync: syncMarkView('sprint', data?.pendingFields.fields.sprint),
    prioritySync: syncMarkView('priority', data?.pendingFields.fields.priority),
    epicSync: syncMarkView('epic', data?.pendingFields.fields.epic),
    statusActions,
    statusSync: syncMarkView('status', data?.pendingFields.status),
    assigneeSync: syncMarkView('assignee', data?.pendingFields.assignee),
  });
}
