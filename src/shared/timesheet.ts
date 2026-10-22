// Timesheet drafts from activity signals (docs/plans/activity.md › Timesheet
// generation): each working day filled to its hours, less what is logged,
// shared among the day's issues by their signals' weight, in 15-minute steps
// of at least 30 minutes, stacked from the start of the work day around the
// time already logged. Pure and deterministic: main runs it, tests can too.

import type { ActivityKind, ActivitySignal } from './activity';
import { addDays, dayStart, HOUR_MS, isoDate } from './calendar';

/** How much each kind of signal says about where the time went. Revisit once tried. */
export const SIGNAL_WEIGHTS: Record<ActivityKind, number> = {
  commit: 1,
  comment: 1,
  status: 1,
  created: 1,
  assigned: 0.5,
  field: 0.5,
  // Already time: subtracted from the day, never weighed.
  worklog: 0,
};

/** A draft's id: `draft-` and a uuid, never a worklog's. */
export const isDraftId = (id: string) => id.startsWith('draft-');

const STEP = 15 * 60;
const MIN_STEPS = 2;
/** How far back a day without signals looks for the issues to carry. */
const CARRY_DAYS = 14;

/** One draft as generated, before it is stored. */
export interface DraftPlan {
  day: string;
  /** `UNASSIGNED` for commits naming no issue. */
  issueKey: string;
  /** Epoch ms. */
  startedAt: number;
  seconds: number;
  /** From an earlier working day: this one had no signals. */
  carried: boolean;
  /** `3 commits, 1 comment`, or `Carried from Mon 19 Oct`. */
  reason: string;
}

export interface DraftInput {
  /** The days to fill (YYYY-MM-DD), in order. */
  days: readonly string[];
  isWorkingDay: (day: string) => boolean;
  /** Hours in a working day (working hours less the break). */
  dayHours: number;
  /** The work day's start, in hours from midnight. */
  workFrom: number;
  /** The days' signals, and those of the `CARRY_DAYS` before the first. */
  signals: readonly ActivitySignal[];
  /** What is already logged on those days. */
  logged: readonly { startedAt: number; seconds: number }[];
  /** Whether an issue is done now (it isn't carried). */
  isDone: (key: string) => boolean;
}

const NOUNS: Record<ActivityKind, [string, string]> = {
  commit: ['commit', 'commits'],
  comment: ['comment', 'comments'],
  status: ['status move', 'status moves'],
  created: ['created', 'created'],
  assigned: ['assignment', 'assignments'],
  field: ['change', 'changes'],
  worklog: ['worklog', 'worklogs'],
};

interface IssueDay {
  key: string;
  weight: number;
  first: number;
  kinds: Map<ActivityKind, number>;
}

/**
 * The key of time no issue claims: a commit naming none. Its draft waits for
 * the user to pick the issue; it is never carried.
 */
export const UNASSIGNED = '';

/** The weighed issues of one day, by key; `UNASSIGNED` for keyless commits. */
function issuesOn(day: string, signals: readonly ActivitySignal[]) {
  const issues = new Map<string, IssueDay>();
  for (const signal of signals) {
    const weight = SIGNAL_WEIGHTS[signal.kind];
    const key =
      signal.issueKey ?? (signal.kind === 'commit' ? UNASSIGNED : undefined);
    if (key === undefined || weight === 0) continue;
    if (isoDate(new Date(signal.at)) !== day) continue;
    const issue = issues.get(key) ?? {
      key,
      weight: 0,
      first: signal.at,
      kinds: new Map(),
    };
    issue.weight += weight;
    issue.first = Math.min(issue.first, signal.at);
    issue.kinds.set(signal.kind, (issue.kinds.get(signal.kind) ?? 0) + 1);
    issues.set(issue.key, issue);
  }
  return issues;
}

const reasonOf = (issue: IssueDay) =>
  [...issue.kinds]
    .map(([kind, n]) => `${n} ${NOUNS[kind][n === 1 ? 0 : 1]}`)
    .join(', ') + (issue.key === UNASSIGNED ? ' naming no issue' : '');

/** The keys a later day without signals carries: real issues only. */
const carriable = (issues: Map<string, IssueDay>) =>
  [...issues.keys()].filter((key) => key !== UNASSIGNED);

/**
 * `steps` shared by weight, largest remainders first; then, while an issue
 * gets fewer than `MIN_STEPS`, the lightest goes and its share is shared again.
 */
export function shareSteps(
  weights: readonly number[],
  steps: number,
): number[] {
  const kept = weights.map((_, i) => i);
  for (;;) {
    const total = kept.reduce((sum, i) => sum + weights[i], 0);
    const exact = kept.map((i) => (weights[i] / total) * steps);
    const shares = exact.map(Math.floor);
    let left = steps - shares.reduce((sum, n) => sum + n, 0);
    const order = exact
      .map((value, j) => ({ j, rest: value - Math.floor(value) }))
      .sort((a, b) => b.rest - a.rest);
    for (const { j } of order) {
      if (left === 0) break;
      shares[j] += 1;
      left -= 1;
    }
    const short = shares.some((n) => n < MIN_STEPS);
    if (!short || kept.length === 1) {
      const result = weights.map(() => 0);
      kept.forEach((i, j) => (result[i] = shares[j]));
      return result;
    }
    // Drop the lightest (the latest among equals).
    let lightest = 0;
    for (let j = 1; j < kept.length; j++)
      if (weights[kept[j]] <= weights[kept[lightest]]) lightest = j;
    kept.splice(lightest, 1);
  }
}

/** The first start from `cursor` (ms) where `seconds` fit between `busy` intervals. */
function nextFree(
  cursor: number,
  seconds: number,
  busy: readonly { start: number; end: number }[],
) {
  let start = cursor;
  for (const interval of busy) {
    if (interval.end <= start) continue;
    if (interval.start >= start + seconds * 1000) break;
    start = interval.end;
  }
  return start;
}

const shortDay = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** The drafts that fill `input.days`. */
export function generateDrafts(input: DraftInput): DraftPlan[] {
  const drafts: DraftPlan[] = [];
  const dayCapacity = Math.round((input.dayHours * 3600) / STEP) * STEP;
  // The last day with weighed issues, for days that have none.
  let lastIssues: { day: string; keys: string[] } | null = null;
  for (
    let day = addDays(input.days[0], -CARRY_DAYS);
    day < input.days[0];
    day = addDays(day, 1)
  ) {
    const keys = carriable(issuesOn(day, input.signals));
    if (keys.length > 0) lastIssues = { day, keys };
  }

  for (const day of input.days) {
    const issues = issuesOn(day, input.signals);
    const own = [...issues.values()].sort((a, b) => a.first - b.first);
    const keys = own.map((i) => i.key).filter((key) => key !== UNASSIGNED);
    if (keys.length > 0) lastIssues = { day, keys };
    if (!input.isWorkingDay(day)) continue;

    const midnight = dayStart(day);
    const busy = input.logged
      .filter(
        (w) => w.startedAt >= midnight && w.startedAt < midnight + 24 * HOUR_MS,
      )
      .map((w) => ({ start: w.startedAt, end: w.startedAt + w.seconds * 1000 }))
      .sort((a, b) => a.start - b.start);
    const logged = busy.reduce((sum, b) => sum + (b.end - b.start) / 1000, 0);
    const steps = Math.floor(Math.max(0, dayCapacity - logged) / STEP);
    if (steps < MIN_STEPS) continue;

    const carried = own.length === 0;
    const from = lastIssues?.day;
    const picked = carried
      ? (lastIssues?.keys ?? [])
          .filter((key) => !input.isDone(key))
          .map((key) => ({
            key,
            weight: 1,
            reason: `Carried from ${shortDay.format(new Date(dayStart(from!)))}`,
          }))
      : own.map((issue) => ({
          key: issue.key,
          weight: issue.weight,
          reason: reasonOf(issue),
        }));
    if (picked.length === 0) continue;

    const shares = shareSteps(
      picked.map((p) => p.weight),
      steps,
    );
    let cursor = midnight + input.workFrom * HOUR_MS;
    picked.forEach((issue, index) => {
      const seconds = shares[index] * STEP;
      if (seconds === 0) return;
      const startedAt = nextFree(cursor, seconds, busy);
      drafts.push({
        day,
        issueKey: issue.key,
        startedAt,
        seconds,
        carried,
        reason: issue.reason,
      });
      cursor = startedAt + seconds * 1000;
    });
  }
  return drafts;
}
