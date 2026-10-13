// How issues look in lists and on the board: the fields a row or card shows,
// per the view's display options. Shared by every issue list view.

import type { Issue } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import type { IssueProperty } from '../../shared/issue-display';
import {
  epicView,
  statusKind,
  type EpicTone,
  type GroupMarker,
  type StatusKind,
} from '../../shared/workflow';

/** An issue shaped for rows and cards. */
export interface IssueViewItem {
  issueKey: string;
  title: string;
  status: StatusKind;
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  age?: string;
}

export interface IssueViewGroup {
  id: string;
  title: string;
  marker: GroupMarker;
  issues: IssueViewItem[];
}

/** An issue as a row or card draws it, with only the `shown` properties. */
export function toViewItem(
  issue: Issue,
  now: number,
  shown: ReadonlySet<IssueProperty>,
): IssueViewItem {
  return {
    issueKey: issue.key,
    title: issue.summary,
    status: statusKind(issue.status),
    parentKey: shown.has('parent') ? issue.parent?.key : undefined,
    epic: shown.has('epic') && issue.epic ? epicView(issue.epic) : undefined,
    age: shown.has('updated') ? formatAge(issue.updatedAt, now) : undefined,
  };
}
