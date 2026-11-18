// Timers (docs/plans/playbooks.md › Timers): one entry per issue per day, as
// it will be logged: when it was first started that day, the time it holds,
// and, while it runs, since when (so nothing ticks: a crash or a quit loses
// nothing). Starting it again resumes it; stopping adds what ran. Only
// issues are timed (a draft issue, `D-1`, for work no issue exists for yet).
// Pure helpers for main, MCP and the renderer.

import { addDays, isoDate, parseIsoDate } from './calendar';

/** Who started a timer. */
export type TimerSource = 'manual' | 'playbook' | 'agent' | 'mcp' | 'rule';

/**
 * Where a timer was started from, so a start nobody meant can be traced:
 * the window's controls by name; `window` a command run from a window with
 * nothing more said (⌘K, a shortcut).
 */
export type TimerOrigin =
  | 'sidebar'
  | 'issue-header'
  | 'side-panel'
  | 'preview'
  | 'menu'
  | 'timesheet'
  | 'window'
  | 'mcp'
  | 'playbook'
  | 'rule';

/** How each origin reads: `the sidebar`, `an issue's header`. */
export const TIMER_ORIGIN_NAMES: Record<TimerOrigin, string> = {
  sidebar: 'the sidebar',
  'issue-header': 'an issue’s header',
  'side-panel': 'a side panel',
  preview: 'an issue’s preview',
  menu: 'an issue’s menu',
  timesheet: 'the Timesheet',
  window: '⌘K or a shortcut',
  mcp: 'an MCP client',
  playbook: 'a playbook',
  rule: 'a rule',
};

const ORIGINS = Object.keys(TIMER_ORIGIN_NAMES) as TimerOrigin[];

/** An origin as stored or sent, if it is one. */
export const timerOrigin = (value: unknown): TimerOrigin | undefined =>
  ORIGINS.includes(value as TimerOrigin) ? (value as TimerOrigin) : undefined;

/** An issue's timer for one day. */
export interface TimerEntry {
  /** `timer-…`: also its block's id on the Timesheet. */
  id: string;
  issueKey: string;
  /** The local day it is for (YYYY-MM-DD). */
  day: string;
  /** When it was first started that day (or moved to), epoch ms. */
  startedAt: number;
  /** The time it held when it last stopped (or was set), in seconds. */
  seconds: number;
  /** While it runs: since when, epoch ms; null when stopped. */
  runningSince: number | null;
  source: TimerSource;
  /** Where it was last started from; unknown for older entries. */
  startedFrom?: TimerOrigin;
  /** Taken off the sidebar with × (until it runs again). */
  hidden?: boolean;
  /** The draft its time went into, before timers were accepted directly (older entries). */
  draftId?: string;
}

/**
 * What happened to a running timer, kept behind the entries: started and
 * stopped, and the marks that it may have run on unattended (the screen
 * locked, the machine slept, no input for a while) and their ends.
 */
export type TimerEventKind =
  | 'start'
  | 'stop'
  | 'lock'
  | 'unlock'
  | 'sleep'
  | 'wake'
  | 'idle';

export const TIMER_EVENT_KINDS: readonly TimerEventKind[] = [
  'start',
  'stop',
  'lock',
  'unlock',
  'sleep',
  'wake',
  'idle',
];

/** A start or a stop, or a mark, kept behind the entries: why and where a timer ran. */
export interface TimerEvent {
  entryId: string;
  issueKey: string;
  kind: TimerEventKind;
  /** Epoch ms. */
  at: number;
  from?: TimerOrigin;
}

/** An entry as the `timers` store carries it: with its issue's summary. */
export interface ShownTimer extends TimerEntry {
  /** The stored issue's summary; empty when it isn't stored. */
  summary: string;
}

/** The `timers` store: `day`'s entries. */
export interface TimersState {
  /** The local day the entries are for (YYYY-MM-DD). */
  day: string;
  entries: ShownTimer[];
  /** Running entries that probably should have ended, by id (`suggestTimerEnd`). */
  suggested?: Record<string, SuggestedEnd>;
}

export const newTimerId = () => `timer-${crypto.randomUUID()}`;

/** Whether an id is a timer entry's (a Timesheet block that isn't a draft or worklog). */
export const isTimerId = (id: string) => id.startsWith('timer-');

export const isRunning = (entry: Pick<TimerEntry, 'runningSince'>) =>
  entry.runningSince !== null;

/** The time an entry holds by `now`, in seconds: a running one's run added. */
export function entrySeconds(
  entry: Pick<TimerEntry, 'seconds' | 'runningSince'>,
  now: number,
): number {
  const run =
    entry.runningSince === null
      ? 0
      : Math.max(0, (now - entry.runningSince) / 1000);
  return Math.round(entry.seconds + run);
}

/** Elapsed time as a clock reads it: `0:25`, `1:42`, `12:05`. */
export function clockLabel(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

/** The local day of an epoch ms. */
export const dayOf = (at: number) => isoDate(new Date(at));

/** Local midnight after `day`, epoch ms. */
export const dayEnd = (day: string) => parseIsoDate(addDays(day, 1)).getTime();

/**
 * An entry still running from an earlier day, split at midnight: that day's
 * stopped there, and one for each day after, the last running on. Nothing
 * to split: null. Crash-safe: run whenever, it gives the same days.
 */
export function rolledOver(
  entry: TimerEntry,
  now: number,
  newId: () => string,
): TimerEntry[] | null {
  if (entry.runningSince === null || entry.day >= dayOf(now)) return null;
  const days: TimerEntry[] = [];
  let current = entry;
  while (current.day < dayOf(now)) {
    const midnight = dayEnd(current.day);
    const since = current.runningSince ?? midnight;
    days.push({
      ...current,
      seconds: Math.round(
        current.seconds + Math.max(0, (midnight - since) / 1000),
      ),
      runningSince: null,
    });
    const { draftId: _draft, ...rest } = current;
    current = {
      ...rest,
      id: newId(),
      day: addDays(current.day, 1),
      startedAt: midnight,
      seconds: 0,
      runningSince: midnight,
      hidden: false,
    };
  }
  days.push(current);
  return days;
}

/** An issue timed today, as the sidebar lists it. */
export interface TimedIssue {
  id: string;
  issueKey: string;
  summary: string;
  /** Its time today, in seconds (a running one up to `now`). */
  seconds: number;
  running: boolean;
}

/**
 * The issues timed on `day`: the running first, then the latest started.
 * Those taken off with × don't show until they run again.
 */
export function timedIssues(
  state: TimersState,
  day: string,
  now: number,
): TimedIssue[] {
  // At midnight the store is yesterday's until it next changes: only what runs.
  const entries =
    state.day === day
      ? state.entries
      : state.entries.filter((entry) => isRunning(entry));
  return entries
    .filter((entry) => isRunning(entry) || !entry.hidden)
    .map((entry) => ({
      issue: {
        id: entry.id,
        issueKey: entry.issueKey,
        summary: entry.summary,
        seconds: entrySeconds(entry, now),
        running: isRunning(entry),
      },
      latest: entry.runningSince ?? entry.startedAt,
    }))
    .sort(
      (a, b) =>
        Number(b.issue.running) - Number(a.issue.running) ||
        b.latest - a.latest,
    )
    .map(({ issue }) => issue);
}

/** Why an entry can't take these times; null when it can. */
export function timerBoundsProblem(
  startedAt: number,
  seconds: number,
  now: number,
): string | null {
  if (!Number.isFinite(startedAt)) return 'A timer needs a start.';
  if (!(seconds >= 0)) return 'A timer can’t hold less than nothing.';
  if (startedAt > now) return "A timer can't start in the future.";
  if (startedAt + seconds * 1000 > now + 1000)
    return "A timer can't end in the future.";
  return null;
}

/** "PAY-123" or "3 issues", for labels. */
export function timersLabel(entries: readonly Pick<TimerEntry, 'issueKey'>[]) {
  const keys = [...new Set(entries.map((entry) => entry.issueKey))];
  return keys.length === 1 ? keys[0] : `${keys.length} issues`;
}

/** The marks after which a running timer may have run on unattended. */
const AWAY: readonly TimerEventKind[] = ['lock', 'sleep', 'idle'];

const AWAY_WORDS: Partial<Record<TimerEventKind, string>> = {
  lock: 'the screen locked',
  sleep: 'the computer slept',
  idle: 'you went idle',
};

/** No commit or Jira change on its issue for this long: it may have been left on. */
export const QUIET_MS = 2 * 60 * 60_000;

/** When a running timer probably should have ended, and why. */
export interface SuggestedEnd {
  /** Epoch ms. */
  at: number;
  why: 'away' | 'quiet' | 'workday';
  /** `the screen locked at 12:30`, `no commits or Jira changes since 14:10`. */
  reason: string;
}

/**
 * When a running entry probably should have ended (docs/plans/playbooks.md
 * › Timers), the earliest of: the screen locking, the machine sleeping or
 * long idle while it ran; its issue quiet (no commit or Jira change of the
 * user's) for `QUIET_MS`, from the last one; the working day's end. None
 * while none of them is behind it yet. Offered, never applied.
 */
export function suggestTimerEnd(
  entry: Pick<TimerEntry, 'runningSince' | 'issueKey'>,
  {
    events,
    lastSignal,
    workdayEnd,
    now,
    clock,
  }: {
    /** Its marks, oldest first. */
    events: readonly Pick<TimerEvent, 'kind' | 'at'>[];
    /** The user's latest commit or Jira change on its issue, epoch ms. */
    lastSignal?: number;
    /** The working day's end, epoch ms. */
    workdayEnd: number;
    now: number;
    /** A time as the user reads it: `14:10`. */
    clock: (at: number) => string;
  },
): SuggestedEnd | null {
  const since = entry.runningSince;
  if (since === null) return null;
  const options: SuggestedEnd[] = [];
  const away = events.find(
    (event) => AWAY.includes(event.kind) && event.at > since,
  );
  if (away) {
    options.push({
      at: away.at,
      why: 'away',
      reason: `${AWAY_WORDS[away.kind] ?? 'you went away'} at ${clock(away.at)}`,
    });
  }
  const active = Math.max(since, lastSignal ?? since);
  if (now - active >= QUIET_MS) {
    options.push({
      at: active,
      why: 'quiet',
      reason:
        lastSignal !== undefined && lastSignal > since
          ? `no commits or Jira changes on ${entry.issueKey} since ${clock(active)}`
          : `no commits or Jira changes on ${entry.issueKey} since it started at ${clock(active)}`,
    });
  }
  if (now > workdayEnd && workdayEnd > since) {
    options.push({
      at: workdayEnd,
      why: 'workday',
      reason: `your working day ended at ${clock(workdayEnd)}`,
    });
  }
  if (options.length === 0) return null;
  return options.reduce((a, b) => (b.at < a.at ? b : a));
}
