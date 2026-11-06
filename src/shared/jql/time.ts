// JQL's dates: "2026-10-21", "2026/10/21 14:00", -7d, and the functions
// now(), startOfDay(), endOfDay(), startOfWeek(), ... as moments, epoch ms,
// in local time, as Jira reads them in the user's time zone.

import type { JqlValue } from './ast';

export interface JqlClock {
  now: number;
  /** The first day of the week, 0 = Sunday (the user's setting). */
  weekStartsOn: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** -7d, 2w, +1M, -4h, 30m: a duration from now (`m` is minutes, `M` months). */
const RELATIVE = /^([+-]?)(\d+)([yMwdhm])$/;
const ABSOLUTE =
  /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/;

/** A moment shifted by `count` of `unit` (months and years by the calendar). */
function shift(time: number, count: number, unit: string): number {
  if (unit === 'M' || unit === 'y') {
    const date = new Date(time);
    if (unit === 'M') date.setMonth(date.getMonth() + count);
    else date.setFullYear(date.getFullYear() + count);
    return date.getTime();
  }
  const size: Record<string, number> = {
    w: 7 * DAY,
    d: DAY,
    h: HOUR,
    m: MINUTE,
  };
  // Days and weeks by the calendar too, so a clock change doesn't move them.
  if (unit === 'd' || unit === 'w') {
    const date = new Date(time);
    date.setDate(date.getDate() + count * (unit === 'w' ? 7 : 1));
    return date.getTime();
  }
  return time + count * size[unit];
}

/** A function's increment: `-1`, `+2d`, `-1w`; a bare number is in `unit`. */
function increment(
  time: number,
  arg: string | undefined,
  unit: string,
): number | null {
  if (arg === undefined || arg.trim() === '') return time;
  const match = /^([+-]?)(\d+)([yMwdhm])?$/.exec(arg.trim());
  if (!match) return null;
  const [, sign, count, own] = match;
  return shift(time, Number(count) * (sign === '-' ? -1 : 1), own ?? unit);
}

function startOf(time: number, unit: 'd' | 'w' | 'M' | 'y', clock: JqlClock) {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  if (unit === 'w') {
    const back = (date.getDay() - clock.weekStartsOn + 7) % 7;
    date.setDate(date.getDate() - back);
  } else if (unit === 'M') {
    date.setDate(1);
  } else if (unit === 'y') {
    date.setMonth(0, 1);
  }
  return date.getTime();
}

/** The last millisecond of the period holding `time`, as Jira's end* gives it. */
function endOf(time: number, unit: 'd' | 'w' | 'M' | 'y', clock: JqlClock) {
  return shift(startOf(time, unit, clock), 1, unit === 'M' ? 'M' : unit) - 1;
}

const PERIODS: Record<string, ['start' | 'end', 'd' | 'w' | 'M' | 'y']> = {
  startofday: ['start', 'd'],
  endofday: ['end', 'd'],
  startofweek: ['start', 'w'],
  endofweek: ['end', 'w'],
  startofmonth: ['start', 'M'],
  endofmonth: ['end', 'M'],
  startofyear: ['start', 'y'],
  endofyear: ['end', 'y'],
};

/** The date functions this reads (lower case), for help and tests. */
export const JQL_DATE_FUNCTIONS = ['now', ...Object.keys(PERIODS)];

/**
 * The moment a value names, and whether it's a whole day's start (a date
 * without a time): `due <= "2026-10-21"` holds that day. Null when it
 * isn't a date this reads.
 */
export function jqlMoment(
  value: JqlValue,
  clock: JqlClock,
): { at: number; day: boolean } | null {
  if (value.kind === 'function') {
    const name = value.name.toLowerCase();
    if (name === 'now') {
      return value.args.length === 0 ? { at: clock.now, day: false } : null;
    }
    const period = PERIODS[name];
    if (!period) return null;
    const [edge, unit] = period;
    // The increment moves the reference first: startOfWeek(-1) is last week's start.
    const moved = increment(clock.now, value.args[0], unit);
    if (moved === null) return null;
    return edge === 'start'
      ? { at: startOf(moved, unit, clock), day: true }
      : { at: endOf(moved, unit, clock), day: false };
  }
  if (value.kind !== 'text') return null;
  const text = value.text.trim();
  const relative = RELATIVE.exec(text);
  if (relative) {
    const [, sign, count, unit] = relative;
    return {
      at: shift(clock.now, Number(count) * (sign === '-' ? -1 : 1), unit),
      day: false,
    };
  }
  const absolute = ABSOLUTE.exec(text);
  if (absolute) {
    const [, year, month, day, hours, minutes] = absolute;
    const date = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      hours ? Number(hours) : 0,
      minutes ? Number(minutes) : 0,
    );
    return { at: date.getTime(), day: !hours };
  }
  return null;
}

/** Local `YYYY-MM-DD` of a moment. */
export function jqlDay(time: number): string {
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Whether a moment is its day's local midnight. */
export const isMidnight = (time: number) =>
  startOf(time, 'd', { now: time, weekStartsOn: 0 }) === time;
