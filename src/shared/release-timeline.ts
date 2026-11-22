// The Releases page's Timeline (docs/plans/releases-page.md): its releases
// and their issues on one axis of weeks, a Gantt. Each release a bar from
// the one before it in its line (else its first issue's start) to its day,
// filled by its share done, in its role's colour; each issue a bar from its
// start to its due date, else to its release's day while open. Pure.

import { DAY_MS, addDays, dayStart, isoDate, startOfWeekOn } from './calendar';
import type { Issue } from './data/models';
import type { GanttBar, TimelineWeek } from './epic-timeline';
import { laneOf, type ReleaseLane } from './release-lanes';
import { isLate } from './release-schedule';
import { columnOf, EPIC_COLUMNS, type GroupTone } from './workflow';

/** A release's bar: its span, its share done, and where its day falls. */
export interface ReleaseBar extends GanttBar {
  /** Its issues done, 0–1. */
  done: number;
  /** No date: it runs to the axis's end, outlined. */
  outline: boolean;
  /** Its day along the axis (0–1), when it has one. */
  day?: number;
}

export interface ReleaseTimeline {
  weeks: TimelineWeek[];
  /** Today along the axis (0–1). */
  today: number;
  /** By release key. */
  releases: Record<string, ReleaseBar>;
  /** By issue key. */
  bars: Record<string, GanttBar>;
}

type Dated = Pick<
  Issue,
  | 'key'
  | 'status'
  | 'fixVersions'
  | 'startDate'
  | 'dueDate'
  | 'createdAt'
  | 'updatedAt'
>;

/** Without a start of its own, a release this long before its day. */
const RELEASE_LEAD_DAYS = 14;

const day = (at: number) => isoDate(new Date(at));

/** A release's colour by its role: shipped, late, current, next. */
export function releaseTone(lane: ReleaseLane, now: number): GroupTone {
  if (lane.released) return 'ok';
  if (isLate(lane, now)) return 'bad';
  return lane.role === 'current' ? 'info' : 'muted';
}

/**
 * The Timeline at `now`, in weeks starting on `weekStartsOn` (0 = Sunday):
 * the axis runs from the first bar's start to the last bar's end (today
 * included), a week to spare on the right.
 */
export function releaseTimeline(
  lanes: readonly ReleaseLane[],
  issues: readonly Dated[],
  { now, weekStartsOn }: { now: number; weekStartsOn: number },
): ReleaseTimeline {
  const today = day(now);
  const done = (issue: Dated) => issue.status.category === 'done';
  const issueSpans = issues.map((issue) => {
    const start = issue.startDate ?? day(issue.createdAt);
    const release = laneOf(issue.fixVersions, lanes)?.date ?? undefined;
    const end =
      issue.dueDate ??
      (done(issue)
        ? day(issue.updatedAt)
        : release && release > today
          ? release
          : today);
    return { issue, start, end: end < start ? start : end };
  });
  const laneSpans = lanes.map((lane, index) => {
    const before = lanes
      .slice(0, index)
      .filter((other) => other.line === lane.line && other.date)
      .at(-1)?.date;
    const own = issueSpans.filter(
      (span) => laneOf(span.issue.fixVersions, lanes) === lane,
    );
    const first = own.map((span) => span.start).sort()[0];
    const end = lane.date ?? null;
    const start =
      before ??
      (end && first && first < end ? first : undefined) ??
      (end ? addDays(end, -RELEASE_LEAD_DAYS) : (first ?? today));
    return { lane, start, end, own };
  });

  const days = [
    today,
    ...laneSpans.flatMap((span) => [span.start, span.end ?? span.start]),
    ...issueSpans.flatMap((span) => [span.start, span.end]),
  ].sort();
  const last = addDays(days[days.length - 1], 7);
  const weeks: TimelineWeek[] = [];
  for (
    let week = startOfWeekOn(days[0], weekStartsOn);
    week <= last;
    week = addDays(week, 7)
  )
    weeks.push({ day: week });
  const axisStart = dayStart(weeks[0].day);
  const axisEnd = dayStart(weeks[weeks.length - 1].day) + 7 * DAY_MS;
  const x = (value: string) =>
    Math.max(
      0,
      Math.min(1, (dayStart(value) - axisStart) / (axisEnd - axisStart)),
    );

  const releases: Record<string, ReleaseBar> = {};
  for (const { lane, start, end, own } of laneSpans) {
    const finished = own.filter((span) => done(span.issue)).length;
    releases[lane.key] = {
      from: x(start),
      to: end ? x(addDays(end, 1)) : 1,
      tone: releaseTone(lane, now),
      done: own.length > 0 ? finished / own.length : lane.released ? 1 : 0,
      outline: !end,
      ...(end ? { day: x(end) } : {}),
    };
  }
  const bars: Record<string, GanttBar> = {};
  for (const { issue, start, end } of issueSpans) {
    bars[issue.key] = {
      from: x(start),
      to: x(addDays(end, 1)),
      tone: columnOf(issue.status, EPIC_COLUMNS)?.tone ?? 'muted',
    };
  }
  return { weeks, today: x(today), releases, bars };
}
