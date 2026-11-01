// An epic's page, shaped for its presenters: its size, its progress bar, its
// groups of issues, its burn-up and what ⌘K offers.

import type { ComponentProps } from 'react';
import { dayStart } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { EpicChild } from '../../shared/data/queries';
import { formatPoints, type EpicProgress } from '../../shared/epic';
import { paceDetail, paceText, type PaceOf } from '../../shared/epic-page';
import type { EpicTimeline } from '../../shared/epic-timeline';
import { formatDayMonth, plural } from '../../shared/format';
import type { IssueGrouping } from '../../shared/issue-display';
import { isDraftIssueKey } from '../../shared/new-issue';
import { groupIssues, type IssueColumn } from '../../shared/workflow';
import type { PaletteSelection } from '../hooks/usePaletteContext';
import type { EpicBurnupPresenter } from '../presenters/EpicBurnupPresenter';
import type { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { draftsGroup, toViewItem, type IssueViewGroup } from './issueShape';

/** The command each mode of the layout switch runs. */
export const VIEW_MODE_COMMANDS = {
  list: 'issues.showList',
  board: 'issues.showBoard',
  timeline: 'issues.showTimeline',
} as const satisfies Record<IssuesViewMode, string>;

/** `10 issues · 27 pts`; points only when some issue has them. */
export function epicSize(count: number, progress: EpicProgress | undefined) {
  return [
    plural(count, 'issue'),
    progress?.unit === 'points' && `${formatPoints(progress.total)} pts`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The progress bar: to do is the track the others leave. */
export function epicProgressView(
  progress: EpicProgress,
): ComponentProps<typeof EpicProgressPresenter> {
  const percent = `${Math.round(progress.done * 100)}%`;
  return {
    label: `${percent} done`,
    percent,
    segments: progress.buckets
      .filter((part) => part.bucket !== 'todo')
      .map((part) => ({
        key: part.bucket,
        tone: part.tone,
        fraction: part.amount / progress.total,
      })),
    legend: progress.legend.map((part, index) => ({
      key: part.bucket,
      tone: part.bucket === 'todo' ? 'track' : part.tone,
      // `Done 5 pts · Review 3`: the unit once, on the first.
      label: `${part.label} ${formatPoints(part.amount)}${
        index === 0 && progress.unit === 'points' ? ' pts' : ''
      }`,
    })),
  };
}

/**
 * Drafts first, in their own group (as My work's); the rest grouped as the
 * view says, by status in workflow order: the epic's columns (Blocked split
 * out), or one per Jira status.
 */
export function epicGroups(
  children: readonly EpicChild[],
  grouping: IssueGrouping,
  columns: readonly IssueColumn[] | undefined,
  now: number,
): IssueViewGroup[] {
  const item = (child: EpicChild) => toViewItem(child, now);
  return [
    ...draftsGroup(
      children.filter((child) => isDraftIssueKey(child.key)).map(item),
    ),
    ...groupIssues(
      children.filter((child) => !isDraftIssueKey(child.key)),
      grouping,
      columns,
    ).map((group) => ({ ...group, issues: group.issues.map(item) })),
  ];
}

/** ⌘K's commands apply to the selected issues, else to the epic itself. */
export function epicPaletteSelection(
  epic: Pick<Issue, 'key' | 'type' | 'summary'>,
  selected: readonly Pick<Issue, 'key' | 'type' | 'summary'>[],
): PaletteSelection {
  const [first] = selected;
  if (!first) {
    return {
      kinds: ['issue'],
      count: 1,
      key: epic.key,
      type: epic.type,
      title: epic.summary,
      issueKeys: [epic.key],
      page: true,
    };
  }
  return {
    kinds: ['issue'],
    count: selected.length,
    key: first.key,
    type: first.type,
    title: first.summary,
    issueKeys: selected.map((child) => child.key),
  };
}

/** A week's title on the burn-up: the last before the pace is today. */
function stopTitle(timeline: EpicTimeline, index: number, whose: PaceOf) {
  const stop = timeline.stops[index];
  const day = formatDayMonth(dayStart(stop.day));
  if (stop.projected) return `${day} at ${whose} pace`;
  const last = index === timeline.stops.length - 1;
  return last || timeline.stops[index + 1]?.projected
    ? 'Today'
    : `Week of ${day}`;
}

/**
 * The burn-up: done against scope by week, the pace ahead, today and the
 * target, and each week's figures. `inProgress`: the epic's own, in `unit`.
 */
export function epicBurnupView(
  timeline: EpicTimeline,
  {
    whose,
    inProgress,
    now,
  }: { whose: PaceOf; inProgress: number; now: number },
): ComponentProps<typeof EpicBurnupPresenter> {
  const unit = (amount: number) =>
    timeline.unit === 'points'
      ? `${formatPoints(amount)} pts`
      : plural(amount, 'issue');
  const { target } = timeline;
  return {
    summary: [
      `${unit(timeline.scopeNow)} scope`,
      `${formatPoints(timeline.doneNow)} done`,
      inProgress > 0 && `${formatPoints(inProgress)} in progress`,
    ]
      .filter(Boolean)
      .join(' · '),
    label: `Burn-up: ${formatPoints(timeline.doneNow)} of ${unit(timeline.scopeNow)} done`,
    lines: [
      { key: 'scope', tone: 'muted', style: 'dashed', points: timeline.scope },
      {
        key: 'done',
        tone: 'sel',
        style: 'solid',
        points: timeline.done,
        area: true,
      },
      {
        key: 'pace',
        tone: 'sel',
        style: 'dotted',
        points: timeline.projection,
      },
    ],
    markers: [
      { key: 'today', x: timeline.today, tone: 'sel' },
      ...(target
        ? [{ key: 'target', x: target.x, tone: 'bad' as const, dashed: true }]
        : []),
    ],
    bands: [{ key: 'range', tone: 'sel', points: timeline.band }],
    regions:
      target && target.x < 1
        ? [{ key: 'late', from: target.x, to: 1, tone: 'bad' }]
        : [],
    stops: timeline.stops.map((stop, index) => ({
      key: stop.day,
      x: stop.x,
      title: stopTitle(timeline, index, whose),
      rows: [
        { label: 'Done', value: unit(stop.done), tone: 'sel' },
        { label: 'Scope', value: unit(stop.scope), tone: 'muted' },
        {
          label: 'Left',
          value: unit(Math.max(0, stop.scope - stop.done)),
          tone: 'muted',
        },
      ],
      dots: [
        { y: stop.doneY, tone: 'sel' },
        { y: stop.scopeY, tone: 'muted' },
      ],
    })),
    legend: [
      {
        key: 'done',
        tone: 'sel',
        line: 'solid',
        label: 'Done',
        value: unit(timeline.doneNow),
      },
      {
        key: 'scope',
        tone: 'muted',
        line: 'dashed',
        label: 'Scope',
        value: unit(timeline.scopeNow),
      },
      ...(timeline.projection.length > 1
        ? [
            {
              key: 'pace',
              tone: 'sel' as const,
              line: 'dotted' as const,
              label: 'Pace',
            },
          ]
        : []),
      ...(target
        ? [
            {
              key: 'target',
              tone: 'bad' as const,
              line: 'dashed' as const,
              label: `Target ${formatDayMonth(dayStart(target.day))}`,
            },
          ]
        : []),
    ],
    pace: paceText(timeline.pace, whose, now),
    paceDetail: paceDetail(timeline.pace, whose, unit),
  };
}
