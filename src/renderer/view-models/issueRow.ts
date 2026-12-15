import type { TreeNode } from '../../shared/tree';
// How issues look in lists and on the board: the fields a row or card shows,
// per the view's display options. Shared by every issue list view.

import type { Face, Issue } from '../../shared/data/models';
import type { EpicChild } from '../../shared/data/queries';
import type { SyncMarkView } from '../primitives';
import type { RelatedView } from './issueRail';
import { syncMarkView } from './syncStatus';
import { formatPoints } from '../../shared/epic';
import { isoDate, parseIsoDate } from '../../shared/calendar';
import { formatAge, formatShortDay } from '../../shared/format';
import { QUIET_DAYS } from '../../shared/projects';
import {
  epicView,
  issueTypeKind,
  priorityLevel,
  statusKind,
  type PriorityLevel,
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

/** What an issue row is drawn from: a stored issue, a search hit, a link. */
export type IssueRowSource = Pick<Issue, 'key' | 'summary' | 'status'> & {
  type?: string;
};

/**
 * What every issue row shows: its key, type icon, summary and status. Each
 * place names them for its presenter (a list row's `issueKey` and `title`,
 * a palette row's `label`) and adds its own.
 */
export interface IssueRowBase {
  key: string;
  type?: IssueTypeView;
  summary: string;
  status: StatusKind;
  /** Jira's name for its status ("Ready to test - DEV"). */
  statusName: string;
}

export function issueRowBase(issue: IssueRowSource): IssueRowBase {
  return {
    key: issue.key,
    type: issueTypeView(issue.type),
    summary: issue.summary,
    status: statusKind(issue.status),
    statusName: issue.status.name,
  };
}

/** An issue as a rail row draws it (Related, the Assistant's context). */
export function relatedView(issue: IssueRowSource): RelatedView {
  const { key, summary, status, type } = issueRowBase(issue);
  return { key, summary, status, type };
}

/** An issue shaped for rows and cards. */
export interface IssueViewItem {
  issueKey: string;
  type?: IssueTypeView;
  title: string;
  status: StatusKind;
  /** Jira's name for its status ("Ready to test - DEV"). */
  statusName?: string;
  parentKey?: string;
  /** Its epic: `key` previews it on hover. */
  epic?: { key: string; name: string; tone: EpicTone };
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
  /** What it blocks that isn't done: a red pill (`Blocks ONE-20`, `Blocks 2`), all of them its tooltip. */
  blocking?: { label: string; title: string };
  /** One word for what happened to it (a standup's `Worked on`), as a pill before its age. */
  tag?: IssueRowTag;
  /** How many suggestions Triage has for it (`✦ 2`); none when 0. */
  suggested?: number;
  /** Its priority, any (`level` for Jira's own, which have a dot). */
  priority?: { name: string; level?: PriorityLevel };
  /** Its due date (`Due Fri 12`); `late` once past and not done. */
  due?: { label: string; late: boolean };
  /** Someone else changed it since it was last opened: a dot. */
  changed?: boolean;
  /** Rows under it, shown while it's expanded: an epic's issues on the Roadmap. */
  children?: IssueViewItem[];
}

/** A row's pill: its words and its tone. */
export interface IssueRowTag {
  label: string;
  tone: 'ok' | 'sel' | 'rev' | 'bad' | 'muted';
  /** Why, as its tooltip (release readiness: the evidence). */
  title?: string;
}

export interface IssueViewGroup {
  id: string;
  title: string;
  marker: GroupMarker;
  issues: IssueViewItem[];
  /** A quiet line at its header's end: what it holds (Unclaimed). */
  detail?: string;
  /** What it is opens as a page (a release's group): ↗ on its header. */
  open?: { label: string; onOpen: () => void };
}

/**
 * A release's group (`release:#4.2`) opens the release's page: ↗ on its
 * header, `Open 4.2`. Any other group: nothing.
 */
export const releaseGroupOpen = (
  group: { id: string; title: string },
  /** None while Releases is off (Settings › Features): no Open. */
  onOpen: ((name: string) => void) | undefined,
): Pick<IssueViewGroup, 'open'> =>
  onOpen && group.id.startsWith('release:') && group.id !== 'release:none'
    ? {
        open: {
          label: `Open ${group.title}`,
          onOpen: () => onOpen(group.title),
        },
      }
    : {};

/**
 * An issue's due date as a row says it: `Due Fri 12` (the month once it's
 * another month's), late once the day is past and it isn't done.
 */
export function dueView(
  dueDate: string | undefined,
  done: boolean,
  now: number,
): IssueViewItem['due'] {
  if (!dueDate) return undefined;
  const day = parseIsoDate(dueDate);
  if (Number.isNaN(day.getTime())) return undefined;
  return {
    label: `Due ${formatShortDay(day, { near: now })}`,
    late: !done && dueDate < isoDate(new Date(now)),
  };
}

/**
 * An issue as a row or card draws it; an epic's issue adds its PR, points
 * and assignee.
 */
export function toViewItem(
  issue: Issue | EpicChild,
  now: number,
): IssueViewItem {
  // An epic's or a project's row: its story points.
  const points = 'points' in issue ? issue.points : undefined;
  const { key, summary, ...row } = issueRowBase(issue);
  return {
    ...row,
    issueKey: key,
    title: summary,
    parentKey: issue.parent?.key,
    epic: issue.epic
      ? { key: issue.epic.key, ...epicView(issue.epic) }
      : undefined,
    age: formatAge(issue.updatedAt, now),
    pullRequest: issue.pullRequest,
    points: points === undefined ? undefined : formatPoints(points),
    // Where its list reads them: an epic's, a project's.
    assignee: issue.assignee,
    statusMark: syncMarkView('status', issue.pendingFields?.status),
    assigneeMark: syncMarkView('assignee', issue.pendingFields?.assignee),
    blocked: issue.blockedBy && `Blocked by ${issue.blockedBy.join(', ')}`,
    blocking: blockingView(issue.blocks),
    priority: issue.priority
      ? { name: issue.priority, level: priorityLevel(issue.priority) }
      : undefined,
    due: dueView(issue.dueDate, issue.status.category === 'done', now),
    changed: issue.changedSinceSeen || undefined,
  };
}

/**
 * A project's Unclaimed, pinned over its list's groups: its open issues with
 * nobody on them and no epic, `no assignee and no epic · oldest 12d`; none
 * when there are none. Its id names the project, so it folds per project.
 */
export function unclaimedGroup(
  projectKey: string,
  issues: readonly Issue[],
  now: number,
): IssueViewGroup[] {
  if (issues.length === 0) return [];
  const oldest = Math.min(...issues.map((issue) => issue.createdAt));
  return [
    {
      id: `unclaimed:${projectKey}`,
      title: 'Unclaimed',
      marker: { kind: 'dot', tone: 'info' },
      issues: issues.map((issue) => toViewItem(issue, now)),
      detail: `no assignee and no epic · oldest ${formatAge(oldest, now)}`,
    },
  ];
}

/**
 * A project's Gone quiet, pinned under Unclaimed: its open issues nobody has
 * updated for over 60 working days, whoever holds them, `untouched 60+
 * working days · oldest 8mo` (the least recently updated); none when there
 * are none. Its id names the project, so it folds per project.
 */
export function quietGroup(
  projectKey: string,
  issues: readonly Issue[],
  now: number,
): IssueViewGroup[] {
  if (issues.length === 0) return [];
  const oldest = Math.min(...issues.map((issue) => issue.updatedAt));
  return [
    {
      id: `quiet:${projectKey}`,
      title: 'Gone quiet',
      marker: { kind: 'dot', tone: 'muted' },
      issues: issues.map((issue) => toViewItem(issue, now)),
      detail: `untouched ${QUIET_DAYS}+ working days · oldest ${formatAge(oldest, now)}`,
    },
  ];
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

/** A row of an issue list: a group or an issue. */
export type IssueListRow =
  | { kind: 'group'; group: IssueViewGroup }
  | { kind: 'issue'; issue: IssueViewItem };

/** An issue's node in the list's tree: a leaf, or its rows under it. */
export const issueNode = (issue: IssueViewItem): TreeNode<IssueListRow> => ({
  key: issue.issueKey,
  item: { kind: 'issue', issue },
  ...(issue.children?.length
    ? { children: issue.children.map(issueNode) }
    : {}),
});

/** A row's Blocks pill: the one issue it blocks, else how many; none when none. */
export function blockingView(
  blocks: readonly string[] | undefined,
): { label: string; title: string } | undefined {
  if (!blocks?.length) return undefined;
  return {
    label:
      blocks.length === 1 ? `Blocks ${blocks[0]}` : `Blocks ${blocks.length}`,
    title: `Blocks ${blocks.join(', ')}`,
  };
}
