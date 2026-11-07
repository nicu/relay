// How long an issue has been the user's and in progress (My work's and
// Standup's Timeline, docs/epic-page.md › My work's Timeline): when it was
// assigned to them, when it first went into progress, when it was done or
// handed on, from the events Relay stores of it. Pure: the query
// `issueTimes` reads the events, this decides; the Timeline draws them on
// the epic Timeline's weeks.

import { DAY_MS, addDays, dayStart, isoDate } from './calendar';
import type { Issue, IssueStatus, StatusCategory } from './data/models';
import type { InboxEventType } from './data/inbox';
import { formatAge } from './format';
import { weekAxis, type GanttBar, type TimelineWeek } from './epic-timeline';
import { columnOf, EPIC_COLUMNS } from './workflow';

/** One stored event of an issue, as far as its times need it. */
export interface IssueHistoryEvent {
  type: InboxEventType;
  /** Epoch ms. */
  at: number;
  /** `status`: the status moved to, by id and name. */
  toId?: string;
  to?: string;
  /** `field`: which (`assignee`: given to someone else). */
  field?: string;
}

/** When an issue became the user's, went into progress and ended. Epoch ms. */
export interface IssueTimes {
  /** Its latest assignment to the user, by anyone, or its creation. */
  assignedAt?: number;
  /**
   * `assignedAt` is its creation: it's theirs and no assignment of it is
   * stored (made theirs, or assigned before Relay kept its events).
   */
  sinceCreated?: boolean;
  /** Its first move into an In progress status. */
  startedAt?: number;
  /** Its last move into Done, while it's still done (else its last update). */
  doneAt?: number;
  /** Given to someone else after `assignedAt`, while it isn't theirs. */
  handedOffAt?: number;
}

/** A status's category: by id among the project's, else by name. */
function categoryOf(
  event: IssueHistoryEvent,
  statuses: readonly IssueStatus[],
): StatusCategory | undefined {
  const byId = statuses.find((status) => status.id === event.toId);
  if (byId) return byId.category;
  const name = event.to?.toLowerCase();
  return statuses.find((status) => status.name.toLowerCase() === name)
    ?.category;
}

const isAssigneeChange = (event: IssueHistoryEvent) =>
  event.type === 'field' && event.field?.toLowerCase() === 'assignee';

/**
 * An issue's times from its stored events (any order), its project's
 * statuses and who the user is.
 */
export function issueTimes({
  issue,
  events,
  statuses,
  me,
}: {
  issue: Pick<Issue, 'createdAt' | 'updatedAt' | 'assigneeId' | 'status'>;
  events: readonly IssueHistoryEvent[];
  statuses: readonly IssueStatus[];
  me: string | null;
}): IssueTimes {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const mine = me !== null && issue.assigneeId === me;
  const assigned = sorted.filter((event) => event.type === 'assigned').at(-1);
  const times: IssueTimes = {};
  if (assigned) times.assignedAt = assigned.at;
  else if (mine && !sorted.some(isAssigneeChange)) {
    times.assignedAt = issue.createdAt;
    times.sinceCreated = true;
  }
  if (times.assignedAt !== undefined && !mine) {
    const after = times.assignedAt;
    const handed = sorted.find(
      (event) => isAssigneeChange(event) && event.at > after,
    );
    if (handed) times.handedOffAt = handed.at;
  }
  const moves = sorted.filter((event) => event.type === 'status');
  const started = moves.find(
    (event) => categoryOf(event, statuses) === 'indeterminate',
  );
  if (started) times.startedAt = started.at;
  if (issue.status.category === 'done') {
    const done = moves
      .filter((event) => categoryOf(event, statuses) === 'done')
      .at(-1);
    times.doneAt = done?.at ?? issue.updatedAt;
  }
  return times;
}

/** Whole calendar days from `from` to `to`. */
const daysBetween = (from: number, to: number) =>
  Math.max(
    0,
    Math.round(
      (dayStart(isoDate(new Date(to))) - dayStart(isoDate(new Date(from)))) /
        DAY_MS,
    ),
  );

const days = (count: number) => (count === 1 ? '1 day' : `${count} days`);

const ago = (at: number, now: number) => {
  const count = daysBetween(at, now);
  if (count === 0) return 'today';
  if (count === 1) return 'yesterday';
  return `${count} days ago`;
};

/** When it stopped running: done, else handed on, else not yet (now). */
export const issueTimesEnd = (times: IssueTimes, now: number) =>
  times.doneAt ?? times.handedOffAt ?? now;

/**
 * What its row says: `Assigned 12 days ago · in progress for 5 days`,
 * `Yours since created 3 days ago · not started`, `… · done yesterday`.
 */
export function issueTimesText(times: IssueTimes, now: number): string {
  const parts: string[] = [];
  if (times.assignedAt === undefined) parts.push('Not assigned to you');
  else if (times.sinceCreated)
    parts.push(`Yours since created ${ago(times.assignedAt, now)}`);
  else parts.push(`Assigned ${ago(times.assignedAt, now)}`);
  if (times.doneAt !== undefined) {
    parts.push(
      times.startedAt !== undefined
        ? `done ${ago(times.doneAt, now)}, after ${days(daysBetween(times.startedAt, times.doneAt))} in progress`
        : `done ${ago(times.doneAt, now)}`,
    );
  } else if (times.startedAt !== undefined) {
    const count = daysBetween(times.startedAt, now);
    parts.push(
      count === 0
        ? 'in progress since today'
        : `in progress for ${days(count)}`,
    );
  } else parts.push('not started');
  if (times.handedOffAt !== undefined)
    parts.push(`handed off ${ago(times.handedOffAt, now)}`);
  return parts.join(' · ');
}

/** One issue on the assignment Timeline. Along the axis, 0–1. */
export interface IssueTimesRow {
  /** From its assignment to its end; none when it was never the user's. */
  bar?: GanttBar;
  /** Where it went into progress. */
  started?: number;
  /** What hovering it says (`issueTimesText`). */
  text: string;
  /** How long it has been theirs, short (`2w`): the row's note. */
  age?: string;
}

export interface IssueTimesTimeline {
  weeks: TimelineWeek[];
  today: number;
  /** By issue key. */
  rows: Record<string, IssueTimesRow>;
}

/**
 * The assignment Timeline at `now`, in weeks starting on `weekStartsOn`:
 * from the earliest assignment or start among `issues` to the week of
 * today. A bar per issue from its assignment to its end (whole days, so
 * one assigned today shows), coloured by status kind as the epic Timeline's;
 * a mark where it went into progress.
 */
export function issueTimesTimeline(
  issues: readonly Pick<Issue, 'key' | 'status'>[],
  times: Readonly<Record<string, IssueTimes>>,
  { now, weekStartsOn }: { now: number; weekStartsOn: number },
): IssueTimesTimeline {
  const today = isoDate(new Date(now));
  const day = (at: number) => isoDate(new Date(at));
  const firsts = issues.flatMap((issue) => {
    const time = times[issue.key];
    return [time?.assignedAt, time?.startedAt].flatMap((at) =>
      at === undefined ? [] : [day(at)],
    );
  });
  const first = [today, ...firsts].sort()[0];
  const axis = weekAxis(first, today, weekStartsOn);
  const rows: Record<string, IssueTimesRow> = {};
  for (const issue of issues) {
    const time = times[issue.key] ?? {};
    const row: IssueTimesRow = { text: issueTimesText(time, now) };
    if (time.assignedAt !== undefined) {
      const end = day(Math.max(time.assignedAt, issueTimesEnd(time, now)));
      row.age = formatAge(time.assignedAt, now);
      row.bar = {
        from: axis.x(dayStart(day(time.assignedAt))),
        to: axis.x(dayStart(addDays(end, 1))),
        tone: columnOf(issue.status, EPIC_COLUMNS)?.tone ?? 'muted',
      };
    }
    if (time.startedAt !== undefined) row.started = axis.x(time.startedAt);
    rows[issue.key] = row;
  }
  return {
    weeks: axis.weeks.map((week) => ({ day: week })),
    today: axis.x(now),
    rows,
  };
}
