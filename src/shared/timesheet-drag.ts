// Dragging a Timesheet block: where a move or a resize lands, snapped to the worklog step and kept in its day.
// The calendar previews with these and runs `worklogs.move` / `worklogs.resize`
// with what they return.

import { atClock, clockSeconds, dayOf, dayStart } from './calendar';

/** When an entry starts and how long it runs. */
export interface EntryTimes {
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
}

const DAY_SECONDS = 24 * 3600;

/** Seconds past local midnight the clock reads at `at` (wall time). */
const sinceMidnight = (at: number) => Math.round(clockSeconds(at));

/** What the clock on `day` reads at `at`: 0 before the day, a full day after. */
const clockBy = (at: number, day: string) => {
  const on = dayOf(at);
  if (on < day) return 0;
  return on > day ? DAY_SECONDS : sinceMidnight(at);
};

const snap = (seconds: number, step: number) =>
  Math.round(seconds / step) * step;

/**
 * An entry dragged `hours` later (negative: earlier) and onto `day`
 * (YYYY-MM-DD): its start snapped to the step, and kept in that day so it
 * ends by midnight. Its length doesn't change.
 */
export function movedEntry(
  entry: EntryTimes,
  {
    day,
    hours,
    stepMinutes,
    endsBy,
  }: {
    day: string;
    hours: number;
    stepMinutes: number;
    /** The latest it may end, epoch ms (a timer's stretch: now). */
    endsBy?: number;
  },
): EntryTimes {
  const step = Math.max(1, stepMinutes) * 60;
  const latest = Math.max(
    0,
    Math.min(
      DAY_SECONDS - entry.seconds,
      endsBy === undefined ? Infinity : clockBy(endsBy, day) - entry.seconds,
    ),
  );
  const from = snap(sinceMidnight(entry.startedAt) + hours * 3600, step);
  const start = Math.min(Math.floor(latest / step) * step, Math.max(0, from));
  return {
    startedAt: atClock(day, start),
    seconds: entry.seconds,
  };
}

/**
 * An entry whose end is dragged `hours` later (negative: earlier): its
 * length snapped to the step, one step at least, ending by midnight, and
 * by `endsBy` when given.
 *
 * `drawnRoom` (a timer's block stacked, not at its real time): the seconds
 * from where its block is drawn to the current time's line. Its end may be
 * dragged as far as that line; longer than fits before `endsBy`, it keeps
 * ending there and starts earlier instead, no earlier than its midnight.
 */
export function resizedEntry(
  entry: EntryTimes,
  {
    hours,
    stepMinutes,
    endsBy,
    drawnRoom,
  }: {
    hours: number;
    stepMinutes: number;
    /** The latest it may end, epoch ms (a timer's entry: now). */
    endsBy?: number;
    drawnRoom?: number;
  },
): EntryTimes {
  const step = Math.max(1, stepMinutes) * 60;
  const room = Math.min(
    DAY_SECONDS - sinceMidnight(entry.startedAt),
    endsBy === undefined
      ? Infinity
      : Math.floor((endsBy - entry.startedAt) / 1000),
  );
  const seconds = Math.max(step, snap(entry.seconds + hours * 3600, step));
  if (drawnRoom !== undefined && endsBy !== undefined && seconds > room) {
    const midnight = dayStart(dayOf(entry.startedAt));
    const most = Math.min(
      Math.floor((endsBy - midnight) / 1000),
      Math.max(drawnRoom, entry.seconds),
    );
    const length = Math.max(
      Math.min(room, entry.seconds),
      Math.min(seconds, Math.floor(most / step) * step),
    );
    if (length > room)
      return { startedAt: endsBy - length * 1000, seconds: length };
  }
  const longest = Math.max(step, Math.floor(room / step) * step);
  return {
    startedAt: entry.startedAt,
    seconds: Math.min(longest, seconds),
  };
}
