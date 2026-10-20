// An epic's Timeline: a burn-up (scope and done by week, the target, and
// where the last four weeks' pace meets scope) and a Gantt bar per issue,
// on one axis of weeks. Pure, from the epic page's stored issues.

import { DAY_MS, addDays, dayStart, isoDate, startOfWeekOn } from './calendar';
import type { EpicChild } from './data/queries';
import { epicAmount, epicUnit, type EpicProgress } from './epic';
import { columnOf, EPIC_COLUMNS, type GroupTone } from './workflow';

/** A point on the chart: x along the axis, y up to the top, both 0–1. */
export interface ChartPoint {
  x: number;
  y: number;
}

export interface TimelineWeek {
  /** Its first day (YYYY-MM-DD). */
  day: string;
}

/** An issue's bar: where it starts and ends along the axis (0–1). */
export interface GanttBar {
  from: number;
  to: number;
  /** Its status kind's colour, as the board's column. */
  tone: GroupTone;
}

/**
 * Where done reaches scope at the last four weeks' pace. `finished`: issues
 * done in those weeks, what the pace rests on; `left`: what's still to do,
 * in the timeline's unit.
 */
export type TimelinePace =
  | { kind: 'done' }
  /** Nothing was done in the last four weeks. */
  | { kind: 'stalled' }
  /** Too few done lately (under `PACE_MIN_FINISHED`) to give a date. */
  | { kind: 'thin'; finished: number; left: number }
  | { kind: 'at'; day: string; finished: number; left: number };

export interface EpicTimeline {
  unit: EpicProgress['unit'];
  weeks: TimelineWeek[];
  /** Now, along the axis. */
  today: number;
  /** The epic's due date, along the axis. */
  target?: { x: number; day: string };
  /** Scope by creation date, to the axis' end (flat after now). */
  scope: ChartPoint[];
  /** Done by resolution date, to now. */
  done: ChartPoint[];
  /** From done now to where it meets scope (cut at the axis' end). */
  projection: ChartPoint[];
  pace: TimelinePace | null;
  scopeNow: number;
  doneNow: number;
  /** By issue key. */
  bars: Record<string, GanttBar>;
}

export const PACE_WEEKS = 4;
/** Fewer issues done in the pace's weeks than this give no date. */
export const PACE_MIN_FINISHED = 3;
/** A projection further out than this past the rest doesn't widen the axis. */
const PROJECTION_REACH_WEEKS = 12;

/**
 * When an issue's bar runs: from its "Start date", else its open sprint's
 * start, else its creation; to its "Due date", else its sprint's end, else
 * its resolution, else today. Days, both included.
 */
export function ganttSpan(child: EpicChild, today: string) {
  const start =
    child.startDate ??
    child.sprint?.start ??
    isoDate(new Date(child.createdAt));
  const end =
    child.dueDate ??
    child.sprint?.end ??
    (child.resolvedAt !== undefined
      ? isoDate(new Date(child.resolvedAt))
      : today);
  return { start, end: end < start ? start : end };
}

/** Resolved, and still done (a reopened issue keeps its old date). */
const resolvedAt = (child: EpicChild) =>
  child.status.category === 'done' ? child.resolvedAt : undefined;

/**
 * The Timeline of an epic's issues at `now`, in weeks starting on
 * `weekStartsOn` (0 = Sunday), with the epic's due date as the target.
 */
export function epicTimeline(
  children: readonly EpicChild[],
  {
    now,
    target,
    weekStartsOn,
  }: { now: number; target?: string; weekStartsOn: number },
): EpicTimeline {
  const unit = epicUnit(children);
  const today = isoDate(new Date(now));
  const spans = children.map((child) => ganttSpan(child, today));

  const amountAt = (
    at: number,
    when: (child: EpicChild) => number | undefined,
  ) =>
    children.reduce((sum, child) => {
      const time = when(child);
      return time !== undefined && time <= at
        ? sum + epicAmount(child, unit)
        : sum;
    }, 0);
  const scopeAt = (at: number) => amountAt(at, (child) => child.createdAt);
  const doneAt = (at: number) => amountAt(at, resolvedAt);
  const scopeNow = scopeAt(now);
  const doneNow = doneAt(now);

  // Where done meets scope at the last four weeks' pace.
  const paceSpan = PACE_WEEKS * 7 * DAY_MS;
  const rate = (doneNow - doneAt(now - paceSpan)) / paceSpan;
  const finished = children.filter((child) => {
    const at = resolvedAt(child);
    return at !== undefined && at > now - paceSpan && at <= now;
  }).length;
  const left = scopeNow - doneNow;
  let pace: TimelinePace | null = null;
  let projectedAt: number | undefined;
  if (scopeNow > 0) {
    if (doneNow >= scopeNow) pace = { kind: 'done' };
    else if (rate <= 0) pace = { kind: 'stalled' };
    else if (finished < PACE_MIN_FINISHED)
      pace = { kind: 'thin', finished, left };
    else {
      projectedAt = now + left / rate;
      pace = {
        kind: 'at',
        day: isoDate(new Date(projectedAt)),
        finished,
        left,
      };
    }
  }

  // Weeks from the first issue's start or creation to the last of today,
  // the target, the bars' ends and (when not far off) the projection.
  const days = [
    today,
    ...spans.flatMap((span) => [span.start, span.end]),
    ...children.map((child) => isoDate(new Date(child.createdAt))),
    ...(target ? [target] : []),
  ].sort();
  let last = days[days.length - 1];
  if (projectedAt !== undefined) {
    const projected = isoDate(new Date(projectedAt));
    if (projected <= addDays(last, PROJECTION_REACH_WEEKS * 7))
      last = projected > last ? projected : last;
  }
  const weeks: string[] = [];
  for (
    let week = startOfWeekOn(days[0], weekStartsOn);
    week <= last;
    week = addDays(week, 7)
  )
    weeks.push(week);
  const start = dayStart(weeks[0]);
  const end = dayStart(addDays(weeks[weeks.length - 1], 7));
  const x = (at: number) =>
    Math.max(0, Math.min(1, (at - start) / (end - start)));

  // Amounts up the chart: the highest scope fills it.
  const top = Math.max(scopeNow, 1);
  const point = (at: number, amount: number): ChartPoint => ({
    x: x(at),
    y: amount / top,
  });
  // Each week's boundary up to now, then now.
  const past = [...weeks.map(dayStart).filter((at) => at < now), now];
  const scope = [
    ...past.map((at) => point(at, scopeAt(at))),
    point(end, scopeNow),
  ];
  const done = past.map((at) => point(at, doneAt(at)));
  let projection: ChartPoint[] = [];
  if (projectedAt !== undefined) {
    const until = Math.min(projectedAt, end);
    projection = [
      point(now, doneNow),
      point(until, doneNow + rate * (until - now)),
    ];
  }

  const bars: Record<string, GanttBar> = {};
  children.forEach((child, index) => {
    const span = spans[index];
    bars[child.key] = {
      from: x(dayStart(span.start)),
      to: x(dayStart(addDays(span.end, 1))),
      tone: columnOf(child.status, EPIC_COLUMNS)?.tone ?? 'muted',
    };
  });

  return {
    unit,
    weeks: weeks.map((day) => ({ day })),
    today: x(now),
    target: target ? { x: x(dayStart(target)), day: target } : undefined,
    scope,
    done,
    projection,
    pace,
    scopeNow,
    doneNow,
    bars,
  };
}
