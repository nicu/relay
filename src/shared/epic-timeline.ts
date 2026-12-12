// An epic's Timeline: a burn-up (scope and done by week, the target, and
// where the last four weeks' pace meets scope) and a Gantt bar per issue,
// on one axis of weeks. Pure, from the epic page's stored issues.

import { DAY_MS, addDays, dayStart, isoDate, startOfWeekOn } from './calendar';
import type { IssueStatus } from './data/models';
import type { EpicChild, StatusMove } from './data/queries';
import type { ProjectStatuses } from './data/rules';
import {
  countedEpicIssues,
  epicAmount,
  epicUnit,
  type EpicProgress,
} from './epic';
import {
  columnOf,
  compareStatus,
  EPIC_COLUMNS,
  type GroupTone,
  type StatusOrder,
} from './workflow';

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
  | {
      kind: 'at';
      day: string;
      finished: number;
      left: number;
      /**
       * The finish at the slowest and the fastest of those weeks: a range,
       * not a promise (`early` = `late` when every week was alike; `late`
       * absent when the slowest did nothing).
       */
      early: string;
      late?: string;
    };

/** A week (or now) on the burn-up, for its hover readout. */
export interface TimelineStop {
  x: number;
  /** The day it stands for (YYYY-MM-DD). */
  day: string;
  scope: number;
  done: number;
  /** Where they are up the chart, 0–1. */
  scopeY: number;
  doneY: number;
  /** The status line's figure and height, when it's drawn (not ahead of now). */
  reached?: number;
  reachedY?: number;
  /** Ahead of now: on the pace line, not done yet. */
  projected?: boolean;
}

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
  /**
   * Where done may be ahead, between the slowest and the fastest of the
   * pace's weeks: the fast edge then the slow one back, a closed shape.
   */
  band: ChartPoint[];
  /** The weeks up to now, now, and the pace's weeks ahead: what hover reads. */
  stops: TimelineStop[];
  pace: TimelinePace | null;
  scopeNow: number;
  doneNow: number;
  /** In progress now (the progress bar's In progress), in the unit. */
  inProgressNow: number;
  /** By issue key. */
  bars: Record<string, GanttBar>;
  /**
   * The status line, when one was asked for and its status is known:
   * issues that reached it (or one past it) by week, to now.
   */
  reached?: { status: string; points: ChartPoint[]; now: number };
}

/**
 * The burn-up's third line: issues at a status or past it in the workflow,
 * by when they got there (Jira's changelogs, `history`).
 */
export interface StatusLine {
  /** The status's lower-case name (`IssueDisplay.burnupStatus`). */
  status: string;
  /** Each issue's status changes, oldest first; absent until read. */
  history: Readonly<Record<string, readonly StatusMove[]>>;
  /** The projects' statuses: where the chosen one sits in each workflow. */
  statuses: readonly ProjectStatuses[];
  order?: StatusOrder;
}

/**
 * The chosen status as each project has it (by name), else as any project
 * has it, for an issue in a project without one of that name.
 */
function lineStatus(line: StatusLine, projectKey: string) {
  const named = (project: ProjectStatuses) =>
    project.statuses.find(
      (status) => status.name.trim().toLowerCase() === line.status,
    );
  const own = line.statuses.find((p) => p.projectKey === projectKey);
  const here = own && named(own);
  if (here) return { projectKey, status: here };
  for (const project of line.statuses) {
    const status = named(project);
    if (status) return { projectKey: project.projectKey, status };
  }
  return undefined;
}

/**
 * What the status line can follow (View › Burn-up Line): the statuses
 * before done, in workflow order, each name once (`key` its lower-case
 * name, as `IssueDisplay.burnupStatus`).
 */
export function statusLineChoices(
  statuses: readonly IssueStatus[],
): { key: string; name: string; status: IssueStatus }[] {
  const seen = new Set<string>();
  const choices: { key: string; name: string; status: IssueStatus }[] = [];
  for (const status of statuses) {
    const key = status.name.trim().toLowerCase();
    if (status.category === 'done' || seen.has(key)) continue;
    seen.add(key);
    choices.push({ key, name: status.name, status });
  }
  return choices;
}

/** The chosen status's name as Jira writes it, when any project has it. */
export function statusLineName(line: StatusLine): string | undefined {
  for (const project of line.statuses) {
    const status = project.statuses.find(
      (one) => one.name.trim().toLowerCase() === line.status,
    );
    if (status) return status.name;
  }
  return undefined;
}

/**
 * When an issue reached the line's status or one past it, while it's still
 * there (one moved back counts from its latest return, as done counts while
 * it's done): from its changelog, the start of its current stretch there,
 * its creation when it began there. Not read yet, its resolution or last
 * update, the nearest the stored issue knows. Undefined while it's short of
 * the status, or no project has it.
 */
export function reachedAt(
  child: EpicChild,
  line: StatusLine,
): number | undefined {
  const target = lineStatus(line, child.projectKey);
  if (!target) return undefined;
  const own = line.statuses.find((p) => p.projectKey === child.projectKey);
  // A changelog's status by id as the project has it (its category),
  // else as named there.
  const statusOf = (id: string | undefined, name: string): IssueStatus =>
    own?.statuses.find((status) => status.id === id) ??
    own?.statuses.find(
      (status) => status.name.trim().toLowerCase() === name.toLowerCase(),
    ) ?? { id: id ?? name, name, category: 'indeterminate' };
  const there = (status: IssueStatus) =>
    compareStatus(
      { projectKey: child.projectKey, status },
      target,
      line.order,
    ) >= 0;
  if (!there(child.status)) return undefined;
  const moves = line.history[child.key];
  if (!moves) return resolvedAt(child) ?? child.updatedAt;
  const first = moves[0];
  let since =
    !first || there(statusOf(first.fromId, first.from ?? ''))
      ? child.createdAt
      : undefined;
  for (const move of moves) {
    if (!there(statusOf(move.toId, move.to))) since = undefined;
    else since ??= move.at;
  }
  // A changelog that ends short of where the issue is: its last update.
  return since ?? child.updatedAt;
}

export const PACE_WEEKS = 4;
/** Fewer issues done in the pace's weeks than this give no date. */
export const PACE_MIN_FINISHED = 3;
/** A projection further out than this past the rest doesn't widen the axis. */
const PROJECTION_REACH_WEEKS = 12;

/**
 * Weeks starting on `weekStartsOn` (0 = Sunday) from the one holding
 * `first` to the one holding `last` (YYYY-MM-DD), and where a time falls
 * along them (0–1): every Timeline's axis.
 */
export function weekAxis(first: string, last: string, weekStartsOn: number) {
  const weeks: string[] = [];
  for (
    let week = startOfWeekOn(first, weekStartsOn);
    week <= last;
    week = addDays(week, 7)
  )
    weeks.push(week);
  const start = dayStart(weeks[0]);
  const end = dayStart(addDays(weeks[weeks.length - 1], 7));
  const x = (at: number) =>
    Math.max(0, Math.min(1, (at - start) / (end - start)));
  return { weeks, start, end, x };
}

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

/**
 * When it was done, while it's still done (a reopened issue keeps its old
 * date): Jira's resolution date, else, for a status closed without a
 * resolution, its last update, the nearest the stored issue knows.
 */
const resolvedAt = (child: EpicChild) =>
  child.status.category === 'done'
    ? (child.resolvedAt ?? child.updatedAt)
    : undefined;

/** Its status group's id on the progress bar (`in-progress`). */
const columnId = (child: EpicChild) =>
  columnOf(child.status, EPIC_COLUMNS)?.id ?? 'todo';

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
    line,
  }: {
    now: number;
    target?: string;
    weekStartsOn: number;
    /** The status line to draw, if any. */
    line?: StatusLine;
  },
): EpicTimeline {
  // The burn-up counts the epic's own (drafts aside); every issue has a bar.
  const counted = countedEpicIssues(children);
  const unit = epicUnit(counted);
  const today = isoDate(new Date(now));
  const spans = children.map((child) => ganttSpan(child, today));

  const amountAt = (
    at: number,
    when: (child: EpicChild) => number | undefined,
  ) =>
    counted.reduce((sum, child) => {
      const time = when(child);
      return time !== undefined && time <= at
        ? sum + epicAmount(child, unit)
        : sum;
    }, 0);
  const scopeAt = (at: number) => amountAt(at, (child) => child.createdAt);
  const doneAt = (at: number) => amountAt(at, resolvedAt);
  const scopeNow = scopeAt(now);
  const doneNow = doneAt(now);
  // The status line, by when each issue reached its status.
  const lineName = line && statusLineName(line);
  const reachedOf = new Map<string, number | undefined>();
  if (line && lineName)
    for (const child of counted)
      reachedOf.set(child.key, reachedAt(child, line));
  const reachedTo = (at: number) =>
    amountAt(at, (child) => reachedOf.get(child.key));
  const inProgressNow = counted.reduce(
    (sum, child) =>
      columnId(child) === 'in-progress' ? sum + epicAmount(child, unit) : sum,
    0,
  );

  // Where done meets scope at the last four weeks' pace.
  const paceSpan = PACE_WEEKS * 7 * DAY_MS;
  const rate = (doneNow - doneAt(now - paceSpan)) / paceSpan;
  const finished = counted.filter((child) => {
    const at = resolvedAt(child);
    return at !== undefined && at > now - paceSpan && at <= now;
  }).length;
  const left = scopeNow - doneNow;
  // Each of the pace's weeks on its own: the slowest and the fastest.
  const weekSpan = 7 * DAY_MS;
  const weekRates = Array.from({ length: PACE_WEEKS }, (_, index) => {
    const to = now - index * weekSpan;
    return (doneAt(to) - doneAt(to - weekSpan)) / weekSpan;
  });
  const slowest = Math.min(...weekRates);
  const fastest = Math.max(...weekRates);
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
        early: isoDate(new Date(now + left / fastest)),
        ...(slowest > 0
          ? { late: isoDate(new Date(now + left / slowest)) }
          : {}),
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
  const { weeks, end, x } = weekAxis(days[0], last, weekStartsOn);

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
  let band: ChartPoint[] = [];
  const stops: TimelineStop[] = past.map((at) => ({
    x: x(at),
    day: isoDate(new Date(at)),
    scope: scopeAt(at),
    done: doneAt(at),
    scopeY: scopeAt(at) / top,
    doneY: doneAt(at) / top,
    ...(lineName
      ? { reached: reachedTo(at), reachedY: reachedTo(at) / top }
      : {}),
  }));
  if (projectedAt !== undefined) {
    const until = Math.min(projectedAt, end);
    projection = [
      point(now, doneNow),
      point(until, doneNow + rate * (until - now)),
    ];
    // Sampled at now, each week ahead and the axis' end, held under scope.
    const ahead = [now, ...weeks.map(dayStart).filter((at) => at > now), end];
    const at = (speed: number, when: number) =>
      Math.min(scopeNow, doneNow + speed * (when - now));
    band = [
      ...ahead.map((when) => point(when, at(fastest, when))),
      ...[...ahead].reverse().map((when) => point(when, at(slowest, when))),
    ];
    // The weeks ahead on the pace line, until it meets scope.
    for (const when of ahead.slice(1, -1)) {
      if (when > until) break;
      stops.push({
        x: x(when),
        day: isoDate(new Date(when)),
        scope: scopeNow,
        done: at(rate, when),
        scopeY: scopeNow / top,
        doneY: at(rate, when) / top,
        projected: true,
      });
    }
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
    band,
    stops,
    pace,
    scopeNow,
    doneNow,
    inProgressNow,
    bars,
    ...(lineName
      ? {
          reached: {
            status: lineName,
            points: past.map((at) => point(at, reachedTo(at))),
            now: reachedTo(now),
          },
        }
      : {}),
  };
}
