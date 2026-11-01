// How issues look in lists and on the board: the fields a row or card shows,
// per the view's display options. Shared by every issue list view.

import type { Face, Issue } from '../../shared/data/models';
import type { EpicChild } from '../../shared/data/queries';
import type { SyncMarkView } from '../primitives';
import { syncMarkView } from './syncStatus';
import { formatPoints } from '../../shared/epic';
import { formatAge } from '../../shared/format';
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
/** An issue as a sidebar row shows it. */
export interface SidebarIssueView {
  summary: string;
  status: StatusKind;
  statusName: string;
  type: string;
  typeKind: IssueTypeKind;
}

export function toSidebarIssue(
  issue: Pick<Issue, 'summary' | 'status' | 'type'>,
): SidebarIssueView {
  return {
    summary: issue.summary,
    status: statusKind(issue.status),
    statusName: issue.status.name,
    type: issue.type,
    typeKind: issueTypeKind(issue.type),
  };
}

export interface IssueViewItem {
  issueKey: string;
  type?: IssueTypeView;
  title: string;
  status: StatusKind;
  /** Jira's name for its status ("Ready to test - DEV"). */
  statusName?: string;
  parentKey?: string;
  epic?: { name: string; tone: EpicTone };
  age?: string;
  /** What an epic's issues also carry (the epic page): PR, points, assignee. */
  pullRequest?: string;
  points?: string;
  assignee?: Face;
  /** A status or assignee change not in Jira yet, or refused. */
  statusMark?: SyncMarkView;
  assigneeMark?: SyncMarkView;
  /** What blocks it and isn't done: `Blocked by ONE-12, ONE-14`. */
  blocked?: string;
}

export interface IssueViewGroup {
  id: string;
  title: string;
  marker: GroupMarker;
  issues: IssueViewItem[];
}

/**
 * An issue as a row or card draws it; an epic's issue adds its PR, points
 * and assignee.
 */
export function toViewItem(
  issue: Issue | EpicChild,
  now: number,
): IssueViewItem {
  const extra = 'fixVersions' in issue ? issue : undefined;
  return {
    issueKey: issue.key,
    type: issueTypeView(issue.type),
    title: issue.summary,
    status: statusKind(issue.status),
    statusName: issue.status.name,
    parentKey: issue.parent?.key,
    epic: issue.epic ? epicView(issue.epic) : undefined,
    age: formatAge(issue.updatedAt, now),
    pullRequest: extra?.pullRequest,
    points:
      extra?.points === undefined ? undefined : formatPoints(extra.points),
    assignee: extra?.assignee,
    statusMark: syncMarkView('status', issue.pending?.status),
    assigneeMark: syncMarkView('assignee', issue.pending?.assignee),
    blocked: issue.blockedBy && `Blocked by ${issue.blockedBy.join(', ')}`,
  };
}

/**
 * Drafts' own group, first wherever issues are grouped (My work, an epic's
 * list and board): none when there are no drafts. Not a status column, so
 * nothing moves into it; a draft dragged out moves to that status.
 */
export function draftsGroup(drafts: IssueViewItem[]): IssueViewGroup[] {
  return drafts.length > 0
    ? [
        {
          id: 'drafts',
          title: 'Drafts',
          marker: { kind: 'dot', tone: 'muted' },
          issues: drafts,
        },
      ]
    : [];
}
