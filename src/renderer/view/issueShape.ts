// How issues look in lists and on the board: the fields a row or card shows,
// per the view's display options. Shared by every issue list view.

import type { EpicChild, Issue } from '../../shared/data/models';
import { formatPoints } from '../../shared/epic';
import { formatAge } from '../../shared/format';
import type { IssueProperty } from '../../shared/issue-display';
import {
  epicView,
  issueTypeKind,
  statusKind,
  type EpicTone,
  type GroupMarker,
  type IssueTypeKind,
  type StatusKind,
} from '../../shared/workflow';

/** An issue type as its icon draws it: the glyph, and the name as its label. */
export interface IssueTypeView {
  kind: IssueTypeKind;
  name: string;
}

/** The icon for an issue type's name ("Bug", "Sub-task"…); none when unknown. */
export function issueTypeView(
  name: string | undefined,
): IssueTypeView | undefined {
  return name ? { kind: issueTypeKind(name), name } : undefined;
}

/** An issue shaped for rows and cards. */
export interface IssueViewItem {
  issueKey: string;
  type?: IssueTypeView;
  title: string;
  status: StatusKind;
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  age?: string;
  /** The epic page's extras: a Bug tag, the PR, points and the assignee. */
  bug?: boolean;
  pullRequest?: string;
  points?: string;
  assignee?: { name: string; avatarUrl?: string };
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
    type: issueTypeView(issue.type),
    title: issue.summary,
    status: statusKind(issue.status),
    parentKey: shown.has('parent') ? issue.parent?.key : undefined,
    epic: shown.has('epic') && issue.epic ? epicView(issue.epic) : undefined,
    age: shown.has('updated') ? formatAge(issue.updatedAt, now) : undefined,
  };
}

/** An epic's issue as the epic page's rows and cards draw it. */
export function toEpicChildItem(child: EpicChild, now: number): IssueViewItem {
  return {
    ...toViewItem(child, now, new Set()),
    bug: issueTypeKind(child.type) === 'bug',
    pullRequest: child.pullRequest,
    points: child.points === undefined ? undefined : formatPoints(child.points),
    assignee: child.assignee,
  };
}
