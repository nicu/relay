// An epic's page, shaped for its presenters: its progress bar, its groups of
// issues and its burn-up. Its size and grouping are shared/epic-page.ts's.

import type { ComponentProps } from 'react';
import { dayStart } from '../../shared/calendar';
import type { EpicChild } from '../../shared/data/queries';
import { formatPoints, type EpicProgress } from '../../shared/epic';
import {
  epicIssueGroups,
  paceDetail,
  paceText,
  type PaceOf,
  donePercent,
} from '../../shared/epic-page';
import type { EpicTimeline } from '../../shared/epic-timeline';
import { formatDayMonth, plural } from '../../shared/format';
import type { IssueGrouping } from '../../shared/issue-display';
import type { ReleaseSchedule } from '../../shared/release-schedule';
import type { IssueColumn } from '../../shared/workflow';
import type { EpicBurnupPresenter } from '../presenters/EpicBurnupPresenter';
import type { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { draftsGroup, toViewItem, type IssueViewGroup } from './issueRow';

/** The command each mode of the layout switch runs. */
export const VIEW_MODE_COMMANDS = {
  list: 'issues.showList',
  board: 'issues.showBoard',
  timeline: 'issues.showTimeline',
  calendar: 'issues.showCalendar',
} as const satisfies Record<IssuesViewMode, string>;

/** The progress bar: to do is the track the others leave. */
export function epicProgressView(
  progress: EpicProgress,
): ComponentProps<typeof EpicProgressPresenter> {
  const percent = donePercent(progress.done);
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

/** The epic's groups (`epicIssueGroups`), drafts first, as rows. */
export function epicGroups(
  children: readonly EpicChild[],
  grouping: IssueGrouping,
  columns: readonly IssueColumn[] | undefined,
  now: number,
  schedule?: ReleaseSchedule,
): IssueViewGroup[] {
  const item = (child: EpicChild) => toViewItem(child, now);
  const { drafts, groups } = epicIssueGroups(
    children,
    grouping,
    columns,
    schedule,
  );
  return [
    ...draftsGroup(drafts.map(item)),
    ...groups.map((group) => ({ ...group, issues: group.issues.map(item) })),
  ];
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
 * target, and each week's figures; with a status line, the issues that
 * reached that status (or past it) beside done. Every figure is the
 * timeline's issues' (the filtered ones), in its unit.
 */
export function epicBurnupView(
  timeline: EpicTimeline,
  {
    whose,
    now,
    words = { scope: 'Scope', done: 'Done' },
  }: {
    whose: PaceOf;
    now: number;
    /** What its lines are called: a project's are Created and Resolved. */
    words?: { scope: string; done: string };
  },
): ComponentProps<typeof EpicBurnupPresenter> {
  const unit = (amount: number) =>
    timeline.unit === 'points'
      ? `${formatPoints(amount)} pts`
      : plural(amount, 'issue');
  const { target, reached } = timeline;
  return {
    summary: [
      `${unit(timeline.scopeNow)} ${words.scope.toLowerCase()}`,
      `${formatPoints(timeline.doneNow)} ${words.done.toLowerCase()}`,
      timeline.inProgressNow > 0 &&
        `${formatPoints(timeline.inProgressNow)} in progress`,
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
      // The status line: issues that reached the chosen status, or past it.
      ...(reached
        ? [
            {
              key: 'reached',
              tone: 'rev' as const,
              style: 'solid' as const,
              points: reached.points,
            },
          ]
        : []),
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
        { label: words.done, value: unit(stop.done), tone: 'sel' },
        ...(reached && stop.reached !== undefined
          ? [
              {
                label: reached.status,
                value: unit(stop.reached),
                tone: 'rev' as const,
              },
            ]
          : []),
        { label: words.scope, value: unit(stop.scope), tone: 'muted' },
        {
          label: 'Left',
          value: unit(Math.max(0, stop.scope - stop.done)),
          tone: 'muted',
        },
      ],
      dots: [
        { y: stop.doneY, tone: 'sel' },
        ...(stop.reachedY !== undefined
          ? [{ y: stop.reachedY, tone: 'rev' as const }]
          : []),
        { y: stop.scopeY, tone: 'muted' },
      ],
    })),
    legend: [
      {
        key: 'done',
        tone: 'sel',
        line: 'solid',
        label: words.done,
        value: unit(timeline.doneNow),
      },
      ...(reached
        ? [
            {
              key: 'reached',
              tone: 'rev' as const,
              line: 'solid' as const,
              label: reached.status,
              value: unit(reached.now),
            },
          ]
        : []),
      {
        key: 'scope',
        tone: 'muted',
        line: 'dashed',
        label: words.scope,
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
