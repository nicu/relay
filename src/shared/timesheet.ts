// Timesheet drafts from activity signals (docs/plans/activity.md › Timesheet
// generation): each working day filled to its hours, less what is logged,
// shared among the day's issues by their signals' weight, in worklog steps
// (15 minutes by default) of at least 30 minutes, stacked from the start of the work day around the
// time already logged. Pure and deterministic: main runs it, tests can too.

import {
  ACTIVITY_KINDS,
  ACTIVITY_NOUNS,
  type ActivityKind,
  type ActivitySignal,
  type CommitSource,
} from './activity';
import {
  addDays,
  atClock,
  dayEnd,
  dayStart,
  isDayOff,
  isoDate,
  parseIsoDate,
  rangeDaysOn,
  startOfMonth,
  type CalendarRange,
  type WorkCalendar,
} from './calendar';
import type { WorklogDraft } from './data/models';
import { formatDay, sentenceCase, formatDuration, plural } from './format';

/**
 * How much each kind of signal says about where the time went, until
 * Settings › Timesheet changes them (`draftRules`).
 */
export const SIGNAL_WEIGHTS: Record<ActivityKind, number> = {
  commit: 1,
  comment: 1,
  status: 1,
  created: 1,
  assigned: 0.5,
  // Handing an issue off ends a piece of work: it counts with that work
  // (`ALONE_NOT_ENOUGH`), never on its own (handing it to whoever closes it).
  handoff: 0.5,
  field: 0.5,
  // Already time: subtracted from the day, never weighed.
  worklog: 0,
};

/** What weighs a signal (Settings › Timesheet): its kind's weight, unless ignored. */
export interface DraftRules {
  weights: Record<ActivityKind, number>;
  /** Field names (lower case) whose changes are no signal: `rank`, `sprint`. */
  ignoredFields: readonly string[];
  /** Projects (`SUPPORT`) and issues (`PAY-12`, upper case) that never get drafts. */
  excluded: readonly string[];
}

export const DEFAULT_DRAFT_RULES: DraftRules = {
  weights: SIGNAL_WEIGHTS,
  ignoredFields: [],
  excluded: [],
};

/** A comma- or line-separated list as its items, trimmed, none empty. */
const listOf = (text: string | null | undefined) =>
  (text ?? '')
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * The rules the preferences set (ignored fields, excluded); each signal
 * weighs `SIGNAL_WEIGHTS` (no longer a setting).
 */
export function draftRules(prefs: {
  draftIgnoredFields: string;
  draftExcluded: string;
}): DraftRules {
  return {
    weights: { ...SIGNAL_WEIGHTS },
    ignoredFields: listOf(prefs.draftIgnoredFields).map((f) => f.toLowerCase()),
    excluded: listOf(prefs.draftExcluded).map((k) => k.toUpperCase()),
  };
}

/** Whether an issue never gets drafts: it, or its project, is excluded. */
export function isExcluded(key: string, rules: DraftRules) {
  const upper = key.toUpperCase();
  return rules.excluded.some(
    (entry) => entry === upper || upper.startsWith(`${entry}-`),
  );
}

/** A signal's weight under the rules, before repeats fade (0: no signal). */
function weightOf(signal: ActivitySignal, rules: DraftRules) {
  if (!signal.issueKey || isExcluded(signal.issueKey, rules)) return 0;
  if (
    signal.kind === 'field' &&
    signal.field &&
    rules.ignoredFields.includes(signal.field.toLowerCase())
  )
    return 0;
  return rules.weights[signal.kind];
}

/**
 * Kinds that repeat without more work behind them (walking a workflow,
 * saving a description again): on one issue in a day, each after the first
 * counts half the one before.
 */
const FADING = new Set<ActivityKind>([
  'status',
  'field',
  'assigned',
  'handoff',
]);

/**
 * What `timesheet.generate` makes drafts for in a Timesheet view: its month,
 * or the days its day or week grid spans.
 */
export function generateParams(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
): { month: string } | { from: string; to: string } {
  if (range === 'month') return { month: startOfMonth(date) };
  const days = rangeDaysOn(range, date, weekStartsOn);
  return { from: days[0], to: addDays(days[days.length - 1], 1) };
}

/** A draft's id: `draft-` and a uuid, never a worklog's. */
export const isDraftId = (id: string) => id.startsWith('draft-');

/** The least an issue gets on a day. */
const MIN_SECONDS = 30 * 60;
/** How far back a day without signals looks for the issues to carry. */
export const CARRY_DAYS = 14;

/** One draft as generated, before it is stored. */
export interface DraftPlan {
  day: string;
  issueKey: string;
  /** Epoch ms. */
  startedAt: number;
  seconds: number;
  /** From an earlier working day: this one had no signals. */
  carried: boolean;
  /** `3 commits, 1 comment`, or `Carried from Mon 19 Oct`. */
  reason: string;
  /** The signals it was made from (a carried one's: its day's), oldest first. */
  evidence: DraftEvidence[];
  /**
   * Set by the user (moved or resized): generating again keeps it as it is,
   * and re-fitting a day (`fitDay`) works around it.
   */
  pinned?: boolean;
}

/** One signal behind a draft, with the weight it got. */
export interface DraftEvidence {
  /** The signal's id (a Jira event's, `w:…`, `g:…`); drafts made before it have none. */
  id?: string;
  at: number;
  kind: ActivityKind;
  label: string;
  weight: number;
  /** A commit's repository, branch and sha. */
  commit?: CommitSource;
}

/** How much a draft rests on (reference/why-draft): 3 strong, 2 medium, 1 weak. */
export type DraftStrength = 1 | 2 | 3;

/** The weight from one source that makes a draft strong on its own. */
const STRONG_WEIGHT = 5;

/**
 * Strong when git and Jira both point at it, or one of them a lot (13
 * commits); medium when there are several signals, weak on a single one.
 */
export function draftStrength(
  evidence: readonly DraftEvidence[],
): DraftStrength {
  const git = evidence.filter((e) => e.commit);
  const jira = evidence.filter((e) => !e.commit);
  const weight = (list: DraftEvidence[]) =>
    list.reduce((sum, e) => sum + e.weight, 0);
  if (git.length > 0 && jira.length > 0) return 3;
  if (Math.max(weight(git), weight(jira)) >= STRONG_WEIGHT) return 3;
  return evidence.length > 1 ? 2 : 1;
}

export const STRENGTH_NAMES: Record<DraftStrength, string> = {
  1: 'Weak',
  2: 'Medium',
  3: 'Strong',
};

export interface DraftInput {
  /** The days to fill (YYYY-MM-DD), in order. */
  days: readonly string[];
  isWorkingDay: (day: string) => boolean;
  /** Hours in a working day (working hours less the break). */
  dayHours: number;
  /** Worklog steps: drafts are whole numbers of them. */
  stepMinutes: number;
  /** The work day's start, in hours from midnight. */
  workFrom: number;
  /** The days' signals, and those of the `CARRY_DAYS` before the first. */
  signals: readonly ActivitySignal[];
  /** What is already logged on those days. */
  logged: readonly { startedAt: number; seconds: number }[];
  /**
   * Drafts the user set (pinned), kept as they are: their time is taken as
   * logged, and their issue gets no other draft that day.
   */
  kept?: readonly { issueKey: string; startedAt: number; seconds: number }[];
  /** Whether an issue may be carried: still the user's, not done. */
  canCarry: (key: string) => boolean;
  /** Weights, ignored fields and excluded issues (`DEFAULT_DRAFT_RULES`). */
  rules?: DraftRules;
}

/** One issue's signals on one day, weighed (`carriableOn`). */
export interface IssueDay {
  key: string;
  weight: number;
  first: number;
  kinds: Map<ActivityKind, number>;
  evidence: DraftEvidence[];
}

/**
 * The weighed issues of one day, by key. A signal naming no issue (a commit
 * without a key) counts toward none: timesheets are made from issues only.
 */
function issuesOn(
  day: string,
  signals: readonly ActivitySignal[],
  rules: DraftRules,
) {
  const issues = new Map<string, IssueDay>();
  const ordered = signals
    .filter((signal) => isoDate(new Date(signal.at)) === day)
    .sort((a, b) => a.at - b.at);
  for (const signal of ordered) {
    const key = signal.issueKey;
    const full = weightOf(signal, rules);
    if (!key || full === 0) continue;
    const seen = issues.get(key)?.kinds.get(signal.kind) ?? 0;
    const weight = FADING.has(signal.kind) ? full / 2 ** seen : full;
    const issue: IssueDay = issues.get(key) ?? {
      key,
      weight: 0,
      first: signal.at,
      kinds: new Map(),
      evidence: [],
    };
    issue.weight += weight;
    issue.first = Math.min(issue.first, signal.at);
    issue.kinds.set(signal.kind, (issue.kinds.get(signal.kind) ?? 0) + 1);
    issue.evidence.push({
      id: signal.id,
      at: signal.at,
      kind: signal.kind,
      label: signal.label,
      weight,
      ...(signal.commit ? { commit: signal.commit } : {}),
    });
    issues.set(issue.key, issue);
  }
  for (const [key, issue] of issues) if (!counts(issue)) issues.delete(key);
  return issues;
}

/** Signals that add to an issue's day but make none on their own. */
const ALONE_NOT_ENOUGH = new Set<ActivityKind>(['handoff']);

/** An issue's day counts when something besides a hand-off happened on it. */
const counts = (issue: IssueDay) =>
  issue.evidence.some((signal) => !ALONE_NOT_ENOUGH.has(signal.kind));

const reasonOf = (issue: IssueDay) =>
  [...issue.kinds]
    .map(([kind, n]) => `${n} ${ACTIVITY_NOUNS[kind][n === 1 ? 0 : 1]}`)
    .join(', ');

/**
 * `steps` shared by weight, largest remainders first; then, while an issue
 * gets fewer than `minSteps`, the lightest goes and its share is shared again.
 */
export function shareSteps(
  weights: readonly number[],
  steps: number,
  minSteps: number,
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
    const short = shares.some((n) => n < minSteps);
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

/** Entries as time intervals (ms), by start. */
const intervals = (
  entries: readonly { startedAt: number; seconds: number }[],
) =>
  entries
    .map((w) => ({ start: w.startedAt, end: w.startedAt + w.seconds * 1000 }))
    .sort((a, b) => a.start - b.start);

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

/**
 * What a later day without signals may carry from `day`: its weighed issues,
 * and the issues time was logged on (weighed by the hours). Standup notes
 * read a day's work the same way (shared/standup.ts).
 */
export function carriableOn(
  day: string,
  signals: readonly ActivitySignal[],
  rules: DraftRules,
) {
  const issues = issuesOn(day, signals, rules);
  for (const signal of signals) {
    if (signal.kind !== 'worklog' || !signal.issueKey || !signal.seconds)
      continue;
    if (isExcluded(signal.issueKey, rules)) continue;
    if (isoDate(new Date(signal.at)) !== day) continue;
    const hours = signal.seconds / 3600;
    const issue: IssueDay = issues.get(signal.issueKey) ?? {
      key: signal.issueKey,
      weight: 0,
      first: signal.at,
      kinds: new Map(),
      evidence: [],
    };
    issue.weight += hours;
    issue.evidence.push({
      id: signal.id,
      at: signal.at,
      kind: 'worklog',
      label: signal.label,
      weight: hours,
    });
    issues.set(issue.key, issue);
  }
  return [...issues.values()].sort((a, b) => a.first - b.first);
}

/**
 * A day without signals carries the latest earlier day (within
 * `CARRY_DAYS`) that has issues still the user's and not done.
 */
export function carryTo(
  day: string,
  history: readonly { day: string; issues: IssueDay[] }[],
  canCarry: (key: string) => boolean,
) {
  const earliest = addDays(day, -CARRY_DAYS);
  for (let i = history.length - 1; i >= 0; i--) {
    const from = history[i];
    if (from.day >= day) continue;
    if (from.day < earliest) break;
    const issues = from.issues.filter((issue) => canCarry(issue.key));
    if (issues.length === 0) continue;
    const reason = `Carried from ${formatDay(dayStart(from.day))}`;
    return issues.map((issue) => ({
      key: issue.key,
      weight: issue.weight,
      reason,
      evidence: issue.evidence,
    }));
  }
  return [];
}

/** The drafts that fill `input.days`. */
export function generateDrafts(input: DraftInput): DraftPlan[] {
  const drafts: DraftPlan[] = [];
  const rules = input.rules ?? DEFAULT_DRAFT_RULES;
  const step = Math.max(1, input.stepMinutes) * 60;
  const minSteps = Math.ceil(MIN_SECONDS / step);
  const dayCapacity = Math.round((input.dayHours * 3600) / step) * step;
  // Earlier days' issues, newest last, for days without signals to carry.
  const history: { day: string; issues: IssueDay[] }[] = [];
  const remember = (day: string) => {
    const issues = carriableOn(day, input.signals, rules);
    if (issues.length > 0) history.push({ day, issues });
  };
  for (
    let day = addDays(input.days[0], -CARRY_DAYS);
    day < input.days[0];
    day = addDays(day, 1)
  )
    remember(day);

  for (const day of input.days) {
    const issues = issuesOn(day, input.signals, rules);
    const own = [...issues.values()].sort((a, b) => a.first - b.first);
    const working = input.isWorkingDay(day);
    // Remembered after this day is filled: it carries to later ones only.
    const later = () => remember(day);
    if (!working) {
      later();
      continue;
    }

    const midnight = dayStart(day);
    const nextMidnight = dayEnd(day);
    const inDay = (w: { startedAt: number }) =>
      w.startedAt >= midnight && w.startedAt < nextMidnight;
    const kept = (input.kept ?? []).filter(inDay);
    const keptKeys = new Set(kept.map((k) => k.issueKey));
    const busy = intervals([...input.logged.filter(inDay), ...kept]);
    const logged = busy.reduce((sum, b) => sum + (b.end - b.start) / 1000, 0);
    const steps = Math.floor(Math.max(0, dayCapacity - logged) / step);
    if (steps < minSteps) {
      later();
      continue;
    }

    const carried = own.length === 0;
    const picked = carried
      ? carryTo(day, history, input.canCarry)
      : own.map((issue) => ({
          key: issue.key,
          weight: issue.weight,
          reason: reasonOf(issue),
          evidence: issue.evidence,
        }));
    later();
    const fresh = picked.filter((issue) => !keptKeys.has(issue.key));
    if (fresh.length === 0) continue;

    const shares = shareSteps(
      fresh.map((p) => p.weight),
      steps,
      minSteps,
    );
    let cursor = atClock(day, input.workFrom * 3600);
    fresh.forEach((issue, index) => {
      const seconds = shares[index] * step;
      if (seconds === 0) return;
      const startedAt = nextFree(cursor, seconds, busy);
      drafts.push({
        day,
        issueKey: issue.key,
        startedAt,
        seconds,
        carried,
        reason: issue.reason,
        evidence: [...issue.evidence].sort((a, b) => a.at - b.at),
      });
      cursor = startedAt + seconds * 1000;
    });
  }
  return drafts;
}

/** A draft as re-fitting a day sees it. */
export interface FitDraft {
  id: string;
  startedAt: number;
  seconds: number;
  pinned?: boolean;
}

/**
 * A day's drafts fitted again after the user changed one (Auto-fit Drafts).
 * The drafts the user set (`pinned`) and what is logged stay; between them
 * the day's free stretches run from the start of the work day, the last one
 * open. Each other draft keeps to the stretch it starts in (or the next):
 * a stretch between two fixed blocks is filled by its drafts, the last one
 * gets what is left of the day's hours. Drafts share a stretch by their
 * lengths now, in worklog steps (one at least), one after another in their
 * order; one left without a step goes (`seconds: 0`). A stretch too short
 * for its drafts passes the latest on to the next. Answers the unpinned
 * drafts whose times change.
 */
export function fitDay(input: {
  day: string;
  drafts: readonly FitDraft[];
  logged: readonly { startedAt: number; seconds: number }[];
  /** Hours in a working day (working hours less the break). */
  dayHours: number;
  stepMinutes: number;
  /** The work day's start, in hours from midnight. */
  workFrom: number;
}): { id: string; startedAt: number; seconds: number }[] {
  const step = Math.max(1, input.stepMinutes) * 60;
  const capacity = Math.round((input.dayHours * 3600) / step) * step;
  const midnight = dayStart(input.day);
  const nextMidnight = dayEnd(input.day);
  const inDay = (w: { startedAt: number }) =>
    w.startedAt >= midnight && w.startedAt < nextMidnight;
  const loose = input.drafts
    .filter((d) => !d.pinned && inDay(d))
    .sort((a, b) => a.startedAt - b.startedAt);
  if (loose.length === 0) return [];
  const busy = intervals([
    ...input.logged.filter(inDay),
    ...input.drafts.filter((d) => d.pinned && inDay(d)),
  ]);
  const used = busy.reduce((sum, b) => sum + (b.end - b.start) / 1000, 0);
  let left = Math.floor(Math.max(0, capacity - used) / step);

  // The free stretches from the work day's start, the last one open.
  const gaps: { start: number; end: number }[] = [];
  let cursor = atClock(input.day, input.workFrom * 3600);
  for (const interval of busy) {
    if (interval.end <= cursor) continue;
    if (interval.start > cursor)
      gaps.push({ start: cursor, end: interval.start });
    cursor = Math.max(cursor, interval.end);
  }
  gaps.push({ start: cursor, end: Infinity });
  const lists = gaps.map((): FitDraft[] => []);
  for (const draft of loose)
    lists[gaps.findIndex((gap) => draft.startedAt < gap.end)].push(draft);

  const fitted: { id: string; startedAt: number; seconds: number }[] = [];
  gaps.forEach((gap, index) => {
    const list = lists[index];
    const open = index === gaps.length - 1;
    const room = open
      ? left
      : Math.min(left, Math.floor((gap.end - gap.start) / 1000 / step));
    while (!open && list.length > room) lists[index + 1].unshift(list.pop()!);
    if (list.length === 0) return;
    const shares =
      room === 0
        ? list.map(() => 0)
        : shareSteps(
            list.map((d) => Math.max(1, d.seconds)),
            room,
            1,
          );
    let at = gap.start;
    list.forEach((draft, j) => {
      const seconds = shares[j] * step;
      fitted.push({
        id: draft.id,
        startedAt: seconds === 0 ? draft.startedAt : at,
        seconds,
      });
      at += seconds * 1000;
      left -= shares[j];
    });
  });
  return fitted.filter((next) => {
    const was = loose.find((d) => d.id === next.id)!;
    return next.startedAt !== was.startedAt || next.seconds !== was.seconds;
  });
}

/** The ids of the signals a generation weighs on the days from `from` up to `to`. */
export function weighedSignalIds(
  signals: readonly ActivitySignal[],
  from: string,
  to: string,
  rules: DraftRules = DEFAULT_DRAFT_RULES,
): string[] {
  return signals
    .filter((signal) => {
      const day = isoDate(new Date(signal.at));
      return weightOf(signal, rules) > 0 && day >= from && day < to;
    })
    .map((signal) => signal.id);
}

/** Seconds logged per day on the days from `from` up to `to`. */
export function loggedByDay(
  logged: readonly { startedAt: number; seconds: number }[],
  from: string,
  to: string,
): Record<string, number> {
  const days: Record<string, number> = {};
  for (const worklog of logged) {
    const day = isoDate(new Date(worklog.startedAt));
    if (day >= from && day < to) days[day] = (days[day] ?? 0) + worklog.seconds;
  }
  return days;
}

/**
 * Time on some days against their working hours (the Timesheet's side
 * panel: its month, its week or day): logged plus drafted is the total,
 * the days off taken out of the target.
 */
export interface TimeTotals {
  /** The days' worked weekdays, days off among them. */
  workdays: number;
  /** Of those, days off (a holiday, a vacation, the calendar feed's). */
  daysOff: number;
  /** Seconds owed: the working days left, each a working day's hours. */
  target: number;
  logged: number;
  drafted: number;
  /** Drafts and timers' entries on the days. */
  drafts: number;
  /** `logged + drafted`. */
  total: number;
  /** Where the time went: by epic, the most first, no epic as `''`. */
  epics: EpicTime[];
}

/** An epic's share of a span's time; `key` `''`: issues with no epic. */
export interface EpicTime {
  key: string;
  /** Its summary, else its key; `''` for no epic. */
  name: string;
  logged: number;
  drafted: number;
}

type TimedEntry = {
  startedAt: number;
  seconds: number;
  epic?: { key: string; summary?: string };
};

/** `entries` summed by epic into `epics`, as `field`. */
function addByEpic(
  epics: Map<string, EpicTime>,
  entries: readonly TimedEntry[],
  field: 'logged' | 'drafted',
) {
  for (const entry of entries) {
    const key = entry.epic?.key ?? '';
    const epic = epics.get(key) ?? {
      key,
      name: entry.epic ? entry.epic.summary || entry.epic.key : '',
      logged: 0,
      drafted: 0,
    };
    epic[field] += entry.seconds;
    epics.set(key, epic);
  }
}

/** `TimeTotals` for `days` (ISO dates); `dayHours`: a working day's hours. */
export function timeTotals({
  days,
  calendar,
  dayHours,
  logged,
  drafts,
}: {
  days: readonly string[];
  calendar: WorkCalendar;
  dayHours: number;
  logged: readonly TimedEntry[];
  drafts: readonly TimedEntry[];
}): TimeTotals {
  const inDays = new Set(days);
  const on = (entry: { startedAt: number }) =>
    inDays.has(isoDate(new Date(entry.startedAt)));
  const sum = (entries: readonly { seconds: number }[]) =>
    entries.reduce((total, entry) => total + entry.seconds, 0);
  const worked = days.filter((day) =>
    calendar.workingDays.includes(parseIsoDate(day).getDay()),
  );
  const daysOff = worked.filter((day) => isDayOff(day, calendar.daysOff));
  const shown = drafts.filter(on);
  const loggedOn = logged.filter(on);
  const loggedSeconds = sum(loggedOn);
  const drafted = sum(shown);
  const epics = new Map<string, EpicTime>();
  addByEpic(epics, loggedOn, 'logged');
  addByEpic(epics, shown, 'drafted');
  return {
    workdays: worked.length,
    daysOff: daysOff.length,
    target: Math.round((worked.length - daysOff.length) * dayHours * 3600),
    logged: loggedSeconds,
    drafted,
    drafts: shown.length,
    total: loggedSeconds + drafted,
    epics: [...epics.values()].sort(
      (a, b) =>
        b.logged + b.drafted - (a.logged + a.drafted) ||
        Number(a.key === '') - Number(b.key === '') ||
        a.name.localeCompare(b.name),
    ),
  };
}

/**
 * Why drafts made from `before` are out of date now: signals weighed now
 * that weren't then, and days whose logged time changed other than by
 * accepting drafts. Null while they still hold.
 */
export function draftsStale(
  before: { signals: readonly string[]; logged: Record<string, number> },
  now: { signals: readonly string[]; logged: Record<string, number> },
): string | null {
  const known = new Set(before.signals);
  const added = now.signals.filter((id) => !known.has(id)).length;
  const days = new Set([
    ...Object.keys(before.logged),
    ...Object.keys(now.logged),
  ]);
  const changed = [...days].filter(
    (day) => (before.logged[day] ?? 0) !== (now.logged[day] ?? 0),
  ).length;
  if (added === 0 && changed === 0) return null;
  const parts = [
    ...(added > 0
      ? [`${added} new ${added === 1 ? 'signal' : 'signals'}`]
      : []),
    ...(changed > 0
      ? [`logged time changed on ${plural(changed, 'day')}`]
      : []),
  ];
  return sentenceCase(`${parts.join(' and ')} since these drafts were made.`);
}

/** `1 commit, 4 status moves`: a draft's signals counted by kind, commits first. */
export function draftSummary(draft: WorklogDraft): string {
  return ACTIVITY_KINDS.map(
    (kind) =>
      [kind, draft.evidence.filter((s) => s.kind === kind).length] as const,
  )
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${ACTIVITY_NOUNS[kind][n === 1 ? 0 : 1]}`)
    .join(', ');
}

/** A draft's signals of one kind, in time order. */
export interface DraftKind {
  kind: ActivityKind;
  signals: DraftEvidence[];
}

/** The signals by kind (commits first), each kind in time order. */
export function draftKinds(draft: WorklogDraft): DraftKind[] {
  return evidenceKinds(draft.evidence);
}

/** Signals by kind (commits first), each kind in time order: a draft's, a standup line's. */
export function evidenceKinds(evidence: readonly DraftEvidence[]): DraftKind[] {
  return ACTIVITY_KINDS.map((kind) => {
    const signals = evidence
      .filter((s) => s.kind === kind)
      .sort((a, b) => a.at - b.at);
    return { kind, signals };
  }).filter((group) => group.signals.length > 0);
}

/** `1 comment`, `3 comments`. */
const counted = (kind: ActivityKind, n: number) =>
  `${n} ${ACTIVITY_NOUNS[kind][n === 1 ? 0 : 1]}`;

/** `6 status moves → Ready to test`: how many, and where they ended. */
export function statusMovesLabel(signals: readonly DraftEvidence[]): string {
  const last = signals.at(-1)?.label.split(' → ').at(-1);
  return `${counted('status', signals.length)}${last ? ` → ${last}` : ''}`;
}

/** `13 commits on feature/PAY-995`: the branch when they share one. */
export function commitsLabel(signals: readonly DraftEvidence[]): string {
  const branches = new Set(signals.map((s) => s.commit?.branch));
  const [branch] = branches;
  return `${counted('commit', signals.length)}${branches.size === 1 && branch ? ` on ${branch}` : ''}`;
}

/** Several signals of a kind as one line: commits by branch, status moves by where they ended. */
export function draftKindLabel({ kind, signals }: DraftKind): string {
  if (kind === 'commit') return commitsLabel(signals);
  if (kind === 'status') return statusMovesLabel(signals);
  return counted(kind, signals.length);
}

/** A day accepting would take past its working hours. */
export interface DayOver {
  day: string;
  /** What the day would hold, logged and accepted, in seconds. */
  total: number;
  /** The working day's length, in seconds. */
  workday: number;
}

/**
 * The days accepting `logs` would take past the working day (`workday`
 * seconds), with what they'd hold: logged already (`loggedOn`) and these.
 * Earliest first; none when every day keeps to it.
 */
export function daysOverWorkday(
  logs: readonly { startedAt: number; seconds: number }[],
  loggedOn: (day: string) => number,
  workday: number,
): DayOver[] {
  const byDay = new Map<string, number>();
  for (const log of logs) {
    const day = isoDate(new Date(log.startedAt));
    byDay.set(day, (byDay.get(day) ?? 0) + log.seconds);
  }
  return [...byDay]
    .map(([day, seconds]) => ({ day, total: loggedOn(day) + seconds, workday }))
    .filter((day) => day.total > workday)
    .sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * What the toast says when accepting would take days past their working
 * hours: the first such day, how far over, and how many more.
 */
export function overtimeMessage(days: readonly DayOver[]): string {
  const [first] = days;
  const over = formatDuration(first.total - first.workday);
  const more =
    days.length > 1
      ? ` (and ${days.length - 1} more ${days.length === 2 ? 'day' : 'days'})`
      : '';
  return `${formatDay(parseIsoDate(first.day))} would hold ${formatDuration(first.total)}, ${over} over your ${formatDuration(first.workday)} day${more}. Log the overtime, or resize and accept again.`;
}
