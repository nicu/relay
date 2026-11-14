// What blocks an issue, as its Jira links and their stored status moves
// record it (board 4: the Blocker done and Waiting on another team rule
// conditions). Pure: the rules engine and Inbox read them the same way.

import { workingDaysBetween, type WorkCalendar } from './calendar';
import type { Evidence } from './evidence';
import { plural } from './format';

const DAY = 86_400_000;

/** An issue blocking another (its `is blocked by` link), as stored. */
export interface Blocker {
  key: string;
  projectKey: string;
  done: boolean;
  /** When it last moved into done, when a stored move says so. */
  doneAt?: number;
  /** When its status last moved, when a stored move says so. */
  movedAt?: number;
}

/** Every blocker is done: since when, and what says so. */
export interface BlockersDone {
  keys: string[];
  /** When the last of them moved to Done. */
  doneAt: number;
  /** Working days since then. */
  days: number;
  evidence: Evidence;
}

/** "today", "yesterday", "3 days ago". */
function ago(at: number, now: number) {
  const days = Math.floor(
    (startOfDay(now) - startOfDay(at)) / DAY + 0.5, // DST: 23 or 25 hours
  );
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

const startOfDay = (at: number) => {
  const date = new Date(at);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

/**
 * Its blockers are all done, and nothing else blocks it: null while any is
 * open, when it has none, or when no stored move says when the last one
 * moved to Done (weak evidence shows nothing).
 */
export function blockersDone(
  blockers: readonly Blocker[],
  now: number,
  calendar: WorkCalendar,
): BlockersDone | null {
  if (blockers.length === 0 || blockers.some((b) => !b.done)) return null;
  const times = blockers.flatMap((b) =>
    b.doneAt === undefined ? [] : [b.doneAt],
  );
  if (times.length === 0) return null;
  const doneAt = Math.max(...times);
  const keys = blockers.map((b) => b.key);
  const last = blockers.find((b) => b.doneAt === doneAt)!;
  const text =
    keys.length === 1
      ? `Its blocker ${last.key} moved to Done ${ago(doneAt, now)}`
      : `${keys.length === 2 ? 'Both blockers' : `All ${keys.length} blockers`} (${keys.join(', ')}) are Done; ${last.key} ${ago(doneAt, now)}`;
  return {
    keys,
    doneAt,
    days: workingDaysBetween(doneAt, now, calendar),
    evidence: { text, keys },
  };
}

/** An open blocker in another project, unchanged for a while. */
export interface WaitingOnTeam {
  key: string;
  projectKey: string;
  /** Whole working days its status hasn't changed. */
  days: number;
  /** No stored move: at least that long (since history was kept). */
  atLeast: boolean;
  evidence: Evidence;
}

/**
 * The open blocker from another project whose status has gone unchanged
 * the longest: since its last stored move, or at least since `seenSince`
 * (how far back stored history reaches) when none is stored. Null when no
 * open blocker is another project's, or it moved within a working day.
 */
export function waitingOnTeam(
  projectKey: string,
  blockers: readonly Blocker[],
  now: number,
  calendar: WorkCalendar,
  seenSince: number,
): WaitingOnTeam | null {
  let best: { blocker: Blocker; since: number } | null = null;
  for (const blocker of blockers) {
    if (blocker.done || blocker.projectKey === projectKey) continue;
    const since = blocker.movedAt ?? seenSince;
    if (!best || since < best.since) best = { blocker, since };
  }
  if (!best) return null;
  const days = Math.floor(workingDaysBetween(best.since, now, calendar));
  if (days < 1) return null;
  const { key } = best.blocker;
  const atLeast = best.blocker.movedAt === undefined;
  return {
    key,
    projectKey: best.blocker.projectKey,
    days,
    atLeast,
    evidence: {
      text: `Blocked by ${key} (${best.blocker.projectKey}), unchanged ${
        atLeast ? `${days}+ working days` : plural(days, 'working day')
      }`,
      keys: [key],
    },
  };
}
