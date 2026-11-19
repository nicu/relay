// A project's epics as stored: the sidebar's open epics of the project and
// the epics in its own list. What its page sums (`projectPage`) and its
// burn-up's status line reads (`historyKeys`).

import { projectList } from '../../shared/data/queries';
import { issueTypeKind } from '../../shared/workflow';
import type { IssueRepository } from './issues';

export function projectEpicRows(
  issues: Pick<IssueRepository, 'listWithRaw'>,
  projectKey: string,
) {
  return [
    ...issues
      .listWithRaw('epics')
      .filter(({ issue }) => issue.projectKey === projectKey),
    ...issues
      .listWithRaw(projectList(projectKey))
      .filter(({ issue }) => issueTypeKind(issue.type) === 'epic'),
  ];
}
