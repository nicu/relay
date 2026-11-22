// A project's Roadmap: a row per epic on one axis of weeks, each a capsule
// from its start to its target with its done share, the pace its timeline
// gives (`epicTimeline`), and the group that says how it's doing. Pure,
// from the project page's stored epics.

import { DAY_MS, addDays, dayStart, isoDate, startOfWeekOn } from './calendar';
import type { EpicChild, ProjectEpic } from './data/queries';
import { countedEpicIssues } from './epic';
import { formatDayMonth, formatDayTitle } from './format';
import {
  filterIssues,
  type FilterContext,
  type IssueFilters,
} from './issue-filters';
import {
  epicTimeline,
  ganttSpan,
  PACE_WEEKS,
  type GanttBar,
  type TimelinePace,
  type TimelineWeek,
} from './epic-timeline';
import {
  columnOf,
  EPIC_COLUMNS,
  issueTypeKind,
  type GroupTone,
} from './workflow';

/** How an epic is doing, in the Roadmap's group order. */
export type RoadmapGroup =
  | 'atRisk'
  | 'onTrack'
  | 'noDates'
  | 'thin'
  | 'notStarted'
  | 'done';

export const ROADMAP_GROUPS: {
  group: RoadmapGroup;
  title: string;
  tone: GroupTone;
}[] = [
  { group: 'atRisk', title: 'At risk', tone: 'bad' },
  { group: 'onTrack', title: 'On track', tone: 'ok' },
  { group: 'noDates', title: 'No dates', tone: 'muted' },
  { group: 'thin', title: 'Not enough progress', tone: 'info' },
  { group: 'notStarted', title: 'Not started', tone: 'muted' },
  { group: 'done', title: 'Done', tone: 'ok' },
];

export interface RoadmapRow {
  key: string;
  group: RoadmapGroup;
  /** Its issues, done ones first in `done` (counts, not points). */
  done: number;
  total: number;
  /** The capsule along the axis (0–1); from its issues' dates when `fromIssues`. */
  from: number;
  to: number;
  /** It has no start or target of its own: the bar is its issues'. */
  fromIssues: boolean;
  /** Its target (Jira's due date), when it has one. */
  target?: { x: number; day: string };
  /** Today to the projected day, when the pace gives one. */
  pace?: { to: number; day: string; early: string };
  /** Whole weeks the projection lands past the target (at risk). */
  weeksLate?: number;
  /** What its timeline says about the pace (the hover tip's words). */
  paceOf: TimelinePace | null;
}

export interface ProjectRoadmap {
  weeks: TimelineWeek[];
  today: number;
  /** By epic key, for those whose issues were read. */
  rows: Record<string, RoadmapRow>;
  /** The epics whose issues weren't read yet: skeleton rows. */
  syncing: string[];
  /**
   * Each issue's bar on the same weeks, by key, as an epic's Timeline draws
   * it (`ganttSpan`, its status's colour): the read epics' issues and those
   * in none (`loose`), shown under their epic or in No epic.
   */
  bars: Record<string, GanttBar>;
}

/** A projection further out than this past the rest doesn't widen the axis. */
const PROJECTION_REACH_WEEKS = 12;

/** Where an epic stands: its group and how late it looks. */
function groupOf(
  epic: EpicChild,
  issues: readonly EpicChild[],
  pace: TimelinePace | null,
): RoadmapGroup {
  if (epic.status.category === 'done' || pace?.kind === 'done') return 'done';
  const started = issues.some((issue) => issue.status.category !== 'new');
  if (!started) return 'notStarted';
  if (!epic.startDate && !epic.dueDate) return 'noDates';
  if (pace?.kind !== 'at') return 'thin';
  return epic.dueDate && pace.day > epic.dueDate ? 'atRisk' : 'onTrack';
}

/**
 * The Roadmap at `now`, in weeks starting on `weekStartsOn` (0 = Sunday):
 * each read epic's capsule, from its "Start date" (else its issues' first
 * start) to its due date (else its issues' last end), on one axis that runs
 * from the first capsule to the last of today, the targets, the capsules'
 * ends and (when not far off) the projections.
 */
export function projectRoadmap(
  epics: readonly ProjectEpic[],
  {
    now,
    weekStartsOn,
    loose = [],
  }: {
    now: number;
    weekStartsOn: number;
    /** Issues in none of the epics (`roadmapLoose`): bars of their own. */
    loose?: readonly EpicChild[];
  },
): ProjectRoadmap {
  const today = isoDate(new Date(now));
  const read = epics.filter((entry) => entry.synced);
  const spans = read.map(({ epic, children }) => {
    const issues = countedEpicIssues(children);
    const timeline = epicTimeline(issues, {
      now,
      target: epic.dueDate,
      weekStartsOn,
    });
    const own = issues.map((issue) => ganttSpan(issue, today));
    const starts = own.map((span) => span.start).sort();
    const ends = own.map((span) => span.end).sort();
    const start = epic.startDate ?? starts[0] ?? today;
    const end = epic.dueDate ?? ends[ends.length - 1] ?? start;
    return {
      epic,
      issues,
      pace: timeline.pace,
      start,
      end: end < start ? start : end,
    };
  });

  // Every issue drawn: the epics' and those in none, each on its own span.
  const drawn = [...read.flatMap((entry) => entry.children), ...loose];
  const issueSpans = drawn.map((issue) => ganttSpan(issue, today));
  const days = [
    today,
    ...spans.flatMap((span) => [span.start, span.end]),
    ...issueSpans.flatMap((span) => [span.start, span.end]),
  ].sort();
  let last = days[days.length - 1];
  const reach = addDays(last, PROJECTION_REACH_WEEKS * 7);
  for (const { pace } of spans) {
    if (pace?.kind === 'at' && pace.day > last && pace.day <= reach)
      last = pace.day;
  }
  const weeks: string[] = [];
  for (
    let week = startOfWeekOn(days[0], weekStartsOn);
    week <= last;
    week = addDays(week, 7)
  )
    weeks.push(week);
  const axisStart = dayStart(weeks[0]);
  const axisEnd = dayStart(addDays(weeks[weeks.length - 1], 7));
  const x = (at: number) =>
    Math.max(0, Math.min(1, (at - axisStart) / (axisEnd - axisStart)));

  const rows: Record<string, RoadmapRow> = {};
  for (const { epic, issues, pace, start, end } of spans) {
    const group = groupOf(epic, issues, pace);
    const done = issues.filter(
      (issue) => columnOf(issue.status, EPIC_COLUMNS)?.id === 'done',
    ).length;
    const target = epic.dueDate
      ? { x: x(dayStart(epic.dueDate)), day: epic.dueDate }
      : undefined;
    const late =
      group === 'atRisk' && pace?.kind === 'at' && epic.dueDate
        ? Math.ceil(
            (dayStart(pace.day) - dayStart(epic.dueDate)) / (7 * DAY_MS),
          )
        : undefined;
    rows[epic.key] = {
      key: epic.key,
      group,
      done,
      total: issues.length,
      from: x(dayStart(start)),
      to: x(dayStart(addDays(end, 1))),
      fromIssues: !epic.startDate && !epic.dueDate,
      target,
      pace:
        pace?.kind === 'at' && group !== 'done'
          ? {
              to: x(dayStart(pace.day)),
              day: pace.day,
              early: pace.early,
            }
          : undefined,
      weeksLate: late,
      paceOf: pace,
    };
  }

  const bars: Record<string, GanttBar> = {};
  drawn.forEach((issue, index) => {
    const span = issueSpans[index];
    bars[issue.key] = {
      from: x(dayStart(span.start)),
      to: x(dayStart(addDays(span.end, 1))),
      tone: columnOf(issue.status, EPIC_COLUMNS)?.tone ?? 'muted',
    };
  });

  return {
    weeks: weeks.map((day) => ({ day })),
    today: x(now),
    rows,
    bars,
    syncing: epics
      .filter((entry) => !entry.synced)
      .map((entry) => entry.epic.key),
  };
}

/**
 * The epics as the page's filters leave them, for the Roadmap: an epic
 * stays when any of its issues passes (`Assignee: You` is the epics with
 * issues of yours, whoever leads the epic), with only those issues, so its
 * bar, `done/total`, pace and group are theirs; the epic's own fields
 * (assignee, status) don't decide, as on its page. Epics whose issues are
 * still coming stay, as Syncing. No filter: the epics as they are.
 */
export function filterRoadmapEpics(
  epics: readonly ProjectEpic[],
  filters: IssueFilters,
  now: number,
  context?: FilterContext,
): readonly ProjectEpic[] {
  if (!Object.values(filters).some((values) => values?.length)) return epics;
  return epics.flatMap((entry) => {
    if (!entry.synced) return [entry];
    const children = filterIssues(entry.children, filters, now, context);
    return countedEpicIssues(children).length > 0
      ? [{ ...entry, children }]
      : [];
  });
}

/**
 * The issues in none of the Roadmap's epics, as the filters leave them: no
 * epic, or one the page doesn't hold (not stored, another project's). Epics
 * themselves aren't issues here. They're drawn in No epic, so every issue
 * the burn-up counts has a row.
 */
export function roadmapLoose(
  issues: readonly EpicChild[],
  epics: readonly ProjectEpic[],
  filters: IssueFilters,
  now: number,
  context?: FilterContext,
): EpicChild[] {
  const held = new Set(epics.map((entry) => entry.epic.key));
  return filterIssues(
    issues.filter(
      (issue) =>
        issueTypeKind(issue.type) !== 'epic' &&
        !held.has(issue.key) &&
        !(issue.epic && held.has(issue.epic.key)),
    ),
    filters,
    now,
    context,
  );
}

/**
 * The epics in the Roadmap's groups, each group in the epics' order; those
 * whose issues are still coming last, in Syncing.
 */
export function roadmapGroups<T extends { key: string }>(
  epics: readonly T[],
  roadmap: ProjectRoadmap,
) {
  const syncing = new Set(roadmap.syncing);
  return [
    ...ROADMAP_GROUPS.map(({ group, title, tone }) => ({
      id: `roadmap:${group}`,
      title,
      marker: { kind: 'dot' as const, tone },
      issues: epics.filter((epic) => roadmap.rows[epic.key]?.group === group),
    })),
    {
      id: 'roadmap:syncing',
      title: 'Syncing',
      marker: { kind: 'dot' as const, tone: 'muted' as const },
      issues: epics.filter((epic) => syncing.has(epic.key)),
    },
  ].filter((entry) => entry.issues.length > 0);
}

/**
 * What hovering an epic's capsule says: `Done 6 · Scope 14 · Left 8 ·
 * Target Fri, 27 Nov · At this pace Fri, 11 Dec (4 Dec at the earliest)`.
 */
export function roadmapTip(row: RoadmapRow, now: number): string {
  const day = (value: string) =>
    formatDayTitle(dayStart(value), now, { otherYear: true });
  const pace = row.paceOf;
  let ahead: string | false = false;
  if (row.group === 'done') ahead = false;
  else if (pace?.kind === 'at')
    ahead = `At this pace ${day(pace.day)}${
      pace.early < pace.day
        ? ` (${formatDayMonth(dayStart(pace.early))} at the earliest)`
        : ''
    }`;
  else if (pace?.kind === 'thin' || pace?.kind === 'stalled')
    ahead = `Too little done in the last ${PACE_WEEKS} weeks to project a date`;
  return [
    `Done ${row.done}`,
    `Scope ${row.total}`,
    `Left ${row.total - row.done}`,
    row.fromIssues
      ? 'Dates: from issues'
      : row.target && `Target ${day(row.target.day)}`,
    ahead,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The epics projected past their target, latest first: the panel's Epics at risk. */
export function epicsAtRisk(roadmap: ProjectRoadmap): RoadmapRow[] {
  return Object.values(roadmap.rows)
    .filter((row) => row.group === 'atRisk')
    .sort((a, b) => (b.weeksLate ?? 0) - (a.weeksLate ?? 0));
}
