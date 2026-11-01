// Activity's signals as heatmaps (reference/heatmap): per source, weekdays ×
// weeks; one day's lanes by half hour; and what one picked dot holds.

import {
  heatLevel,
  repoTone,
  slotOf,
  slotStart,
  SLOT_MINUTES,
  type Activity,
  type ActivityKind,
  type ActivitySignal,
  type SourceTone,
} from '../../shared/activity';
import { addDays, isoDate, parseIsoDate } from '../../shared/calendar';
import type { TreeNode } from '../../shared/tree';
import type { HeatCell, IconName } from '../primitives';

/** A picked dot: a lane (`git`: every repository) on a day, at a slot or all day. */
export interface ActivityBucket {
  lane: string;
  day: string;
  slot: number | null;
}

/** The slots a day's row spans. */
export interface SlotWindow {
  fromHour: number;
  count: number;
}

export interface HeatLaneRow {
  id: string;
  name: string;
  tone: SourceTone;
  /** `86 events`, `23 commits`. */
  count: string;
  cells: HeatCell[];
  /** A repository under Git. */
  child?: boolean;
}

export interface HeatWeeks {
  id: string;
  name: string;
  tone: SourceTone;
  count: string;
  /** A row per week, labelled by its first day (`Oct 5`, then `12`). */
  rows: { label: string | null; cells: HeatCell[] }[];
  /** The weekdays' initials over the columns. */
  axis: (string | null)[];
}

interface Lane {
  id: string;
  name: string;
  tone: SourceTone;
  child?: boolean;
  noun: [string, string];
  has: (signal: ActivitySignal) => boolean;
}

const EVENTS: [string, string] = ['event', 'events'];
export const COMMITS: [string, string] = ['commit', 'commits'];

/** `1,234 commits`: `plural`, with the thousands grouped. */
export const counted = (n: number, [one, many]: [string, string]) =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

/** Jira, then Git summing its repositories (when there are any), then each one. */
function lanes(activity: Activity, withSum: boolean): Lane[] {
  const repos = activity.lanes.filter((lane) => lane.source === 'git');
  return [
    {
      id: 'jira',
      name: 'Jira',
      tone: 'jira',
      noun: EVENTS,
      has: (s) => s.source === 'jira',
    },
    ...(withSum && repos.length > 1
      ? [
          {
            id: 'git',
            name: 'Git',
            tone: 'sum' as const,
            noun: COMMITS,
            has: (s: ActivitySignal) => s.source === 'git',
          },
        ]
      : []),
    ...repos.map((repo, index) => ({
      id: repo.id,
      name: repo.name,
      tone: repoTone(index),
      child: withSum && repos.length > 1,
      noun: COMMITS,
      has: (s: ActivitySignal) => s.lane === repo.id,
    })),
  ];
}

const dayOf = (signal: ActivitySignal) => isoDate(new Date(signal.at));

const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** `Mon 5`. */
export const dayLabel = (day: string) => {
  const date = parseIsoDate(day);
  return `${weekday.format(date)} ${date.getDate()}`;
};

/** `Wed, 21 Oct`, or with its half hour `Wed, 21 Oct · 14:30–15:00`. */
export function bucketTitle(
  bucket: Omit<ActivityBucket, 'lane'>,
  window: SlotWindow,
) {
  const day = dayMonth.format(parseIsoDate(bucket.day));
  if (bucket.slot === null) return day;
  return `${day} · ${slotStart(bucket.slot, window.fromHour)}–${slotStart(bucket.slot + 1, window.fromHour)}`;
}

const isPicked = (
  picked: ActivityBucket | null,
  lane: string,
  day: string,
  slot: number | null,
) =>
  !!picked &&
  picked.lane === lane &&
  picked.day === day &&
  picked.slot === slot;

/** Counts per column of one lane, each lane on its own scale. */
function laneCells(
  signals: ActivitySignal[],
  columns: number,
  columnOf: (signal: ActivitySignal) => number,
  label: (index: number, count: number) => string,
  picked: (index: number) => boolean,
): { cells: HeatCell[]; total: number } {
  const counts = Array.from({ length: columns }, () => 0);
  let total = 0;
  for (const signal of signals) {
    const index = columnOf(signal);
    if (index < 0 || index >= columns) continue;
    counts[index] += 1;
    total += 1;
  }
  const max = Math.max(0, ...counts);
  return {
    total,
    cells: counts.map((count, index) => ({
      level: heatLevel(count, max),
      label: label(index, count),
      selected: picked(index),
      peak: max > 1 && count === max,
    })),
  };
}

/** One lane per source, a dot per half hour of one day. */
export function lanesBySlot(
  activity: Activity,
  day: string,
  window: SlotWindow,
  picked: ActivityBucket | null,
): HeatLaneRow[] {
  const onDay = activity.signals.filter((s) => dayOf(s) === day);
  return lanes(activity, true).map((lane) => {
    const { cells, total } = laneCells(
      onDay.filter(lane.has),
      window.count,
      (signal) => slotOf(signal.at, window.fromHour),
      (slot, count) =>
        `${bucketTitle({ day, slot }, window)} · ${counted(count, lane.noun)}`,
      (slot) => isPicked(picked, lane.id, day, slot),
    );
    return {
      id: lane.id,
      name: lane.name,
      tone: lane.tone,
      child: lane.child,
      count: counted(total, lane.noun),
      cells,
    };
  });
}

const monthName = new Intl.DateTimeFormat(undefined, { month: 'short' });

/**
 * Per source (Jira, then each repository), a calendar: a row per week of
 * `weeks` (their first days, oldest first), its days left to right; each
 * source on its own scale. Days after `today` can't be picked; days outside
 * `workingDays` with nothing on them are dimmed.
 */
export function weekGrids(
  activity: Activity,
  weeks: readonly string[],
  selected: string,
  today: string,
  workingDays: readonly number[],
): HeatWeeks[] {
  // The week's first day, with its month on the first row and where it changes.
  const label = (week: string, index: number) => {
    const date = parseIsoDate(week);
    const newMonth =
      index === 0 ||
      parseIsoDate(weeks[index - 1]).getMonth() !== date.getMonth();
    return newMonth
      ? `${monthName.format(date)} ${date.getDate()}`
      : String(date.getDate());
  };
  const axis = Array.from({ length: 7 }, (_, i) =>
    weekday.format(parseIsoDate(addDays(weeks[0], i))).slice(0, 1),
  );
  return lanes(activity, false).map((lane) => {
    const counts = new Map<string, number>();
    for (const signal of activity.signals.filter(lane.has)) {
      const day = dayOf(signal);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    const max = Math.max(0, ...counts.values());
    const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
    const rows = weeks.map((week, index) => ({
      label: label(week, index),
      cells: Array.from({ length: 7 }, (_, column) => {
        const day = addDays(week, column);
        const count = counts.get(day) ?? 0;
        const future = day > today;
        return {
          level: future ? 0 : heatLevel(count, max),
          peak: max > 1 && count === max,
          label: `${dayLabel(day)} ${monthName.format(parseIsoDate(day))} · ${counted(count, lane.noun)}`,
          selected: day === selected,
          muted:
            future ||
            (count === 0 && !workingDays.includes(parseIsoDate(day).getDay())),
          pickable: !future,
        };
      }),
    }));
    return {
      id: lane.id,
      name: lane.name,
      tone: lane.tone,
      count: counted(total, lane.noun),
      rows,
      axis,
    };
  });
}

/** Hours every other hour under a day's slots (`08`, `10`, …). */
export function slotAxis(window: SlotWindow): (string | null)[] {
  const perHour = 60 / SLOT_MINUTES;
  return Array.from({ length: window.count }, (_, slot) =>
    slot % (perHour * 2) === 0
      ? slotStart(slot, window.fromHour).slice(0, 2)
      : null,
  );
}

/** What a picked dot holds; a lane no source has (`all`) holds every source's. */
export function bucketSignals(
  activity: Activity,
  bucket: ActivityBucket,
  window: SlotWindow,
): ActivitySignal[] {
  const lane = lanes(activity, true).find((l) => l.id === bucket.lane);
  return activity.signals.filter(
    (s) =>
      (lane ? lane.has(s) : true) &&
      dayOf(s) === bucket.day &&
      (bucket.slot === null || slotOf(s.at, window.fromHour) === bucket.slot),
  );
}

/** The key of the group of commits that name no issue. */
const NO_ISSUE = '';

/** A row of a picked dot's tree: an issue, or one of its signals. */
export type BucketNode =
  | { kind: 'issue'; key: string; summary: string; count: number }
  | { kind: 'signal'; signal: ActivitySignal; issueKey: string | null };

/** Signals by issue, the busiest first; commits naming none last. */
export function rootsOf(
  activity: Activity,
  signals: ActivitySignal[],
): TreeNode<BucketNode>[] {
  const byKey = new Map<string, ActivitySignal[]>();
  for (const signal of signals) {
    const key = signal.issueKey ?? NO_ISSUE;
    byKey.set(key, [...(byKey.get(key) ?? []), signal]);
  }
  return [...byKey]
    .sort(
      ([a, x], [b, y]) =>
        Number(a === NO_ISSUE) - Number(b === NO_ISSUE) || y.length - x.length,
    )
    .map(([key, list]) => ({
      key: `issue:${key}`,
      item: {
        kind: 'issue',
        key,
        summary: key ? (activity.summaries[key] ?? '') : 'No issue',
        count: list.length,
      },
      children: list.map((signal) => ({
        key: signal.id,
        item: { kind: 'signal', signal, issueKey: key || null },
      })),
    }));
}

/** A signal's hue: Jira's, or its repository's. */
export function laneTone(
  activity: Activity,
  signal: ActivitySignal,
): SourceTone {
  if (signal.source === 'jira') return 'jira';
  const repos = activity.lanes.filter((lane) => lane.source === 'git');
  return repoTone(
    Math.max(
      0,
      repos.findIndex((lane) => lane.id === signal.lane),
    ),
  );
}

/** A kind's icon and how a count of it reads. */
export const KINDS: Record<
  ActivityKind,
  { icon: IconName; one: string; many: string }
> = {
  commit: { icon: 'commit', one: 'commit', many: 'commits' },
  comment: { icon: 'comment', one: 'comment', many: 'comments' },
  status: { icon: 'status-change', one: 'status move', many: 'status moves' },
  created: { icon: 'plus', one: 'issue created', many: 'issues created' },
  assigned: { icon: 'person', one: 'assignment', many: 'assignments' },
  handoff: { icon: 'person', one: 'hand-off', many: 'hand-offs' },
  field: { icon: 'pencil', one: 'field change', many: 'field changes' },
  worklog: { icon: 'clock', one: 'worklog', many: 'worklogs' },
};

/**
 * A commit's subject without the issue key it opens with (`[PAY-995]: `,
 * `PAY-995 - `): the menu is about that issue already.
 */
export function withoutKey(label: string, issueKey: string): string {
  const key = issueKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = label.replace(
    new RegExp(`^\\s*\\[?${key}\\]?\\s*[:\\-–]?\\s*`, 'i'),
    '',
  );
  return stripped || label;
}
