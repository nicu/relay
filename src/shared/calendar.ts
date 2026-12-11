// Calendar arithmetic for the Timesheet, in local time. Dates travel as
// `YYYY-MM-DD` strings (topic keys, params); times as epoch milliseconds.

export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;

/** Weekday names by `Date.getDay()` (0 is Sunday). */
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

/** `DAY_NAMES` in three letters: Sun, Mon, … */
export const SHORT_DAY_NAMES = DAY_NAMES.map((name) => name.slice(0, 3));

/** What the Timesheet shows: one day, the week around it, or its month. */
export type CalendarRange = 'day' | 'week' | 'month';

/** A column of the Timesheet's grid: its day (YYYY-MM-DD) and heading. */
export interface CalendarDay {
  date: string;
  label: string;
  today: boolean;
}

/** How the Timesheet draws worklogs. Store `week.display`. */
export interface WeekDisplay {
  /**
   * Ignore start times: each day's worklogs, in start order, follow one
   * another from the start of the work day, one per row, never side by side.
   */
  stacked: boolean;
  /**
   * The month's entries as tall as their time (a working day fills the
   * cell, a short day shows its gap), not one line each.
   */
  proportional: boolean;
}

export const BUILT_IN_WEEK_DISPLAY: WeekDisplay = {
  stacked: false,
  proportional: true,
};

/** Coerces untrusted input (IPC params, stored JSON) into valid options. */
export function normalizeWeekDisplay(value: unknown): WeekDisplay {
  const input = (value ?? {}) as Partial<WeekDisplay>;
  return {
    stacked:
      typeof input.stacked === 'boolean'
        ? input.stacked
        : BUILT_IN_WEEK_DISPLAY.stacked,
    proportional:
      typeof input.proportional === 'boolean'
        ? input.proportional
        : BUILT_IN_WEEK_DISPLAY.proportional,
  };
}

/** `2026-10-05` for a local date. */
export function isoDate(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The local day (`2025-11-24`) of an epoch ms, a date or a parsable string. */
export const dayOf = (at: number | string | Date) => isoDate(new Date(at));

/** Local midnight of an ISO date. */
export function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(value: string, days: number) {
  const date = parseIsoDate(value);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

/** The Monday on or before a date. */
export function startOfWeek(value: string) {
  const weekday = (parseIsoDate(value).getDay() + 6) % 7; // Monday = 0
  return addDays(value, -weekday);
}

/** The first of the month containing a date. */
export function startOfMonth(value: string) {
  const date = parseIsoDate(value);
  return isoDate(new Date(date.getFullYear(), date.getMonth(), 1));
}

/**
 * A month as a range (`to` not included): this one by default, the one
 * before (`last`), or the month of a day.
 */
export function monthRange(month: 'last' | string | undefined, today: string) {
  const from =
    month === 'last'
      ? addMonths(startOfMonth(today), -1)
      : startOfMonth(month ?? today);
  return { from, to: addMonths(from, 1) };
}

/** The same day `months` later, clamped to the month's last day. */
export function addMonths(value: string, months: number) {
  const date = parseIsoDate(value);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(
    target.getFullYear(),
    target.getMonth() + 1,
    0,
  ).getDate();
  target.setDate(Math.min(date.getDate(), last));
  return isoDate(target);
}

/** Every day of a date's month. */
export function monthDays(value: string) {
  const first = startOfMonth(value);
  const month = parseIsoDate(first).getMonth();
  const days: string[] = [];
  for (
    let day = first;
    parseIsoDate(day).getMonth() === month;
    day = addDays(day, 1)
  ) {
    days.push(day);
  }
  return days;
}

// ── Working days ─────────────────────────────────────────────────────────
// Which days are worked: the weekdays of Settings › Schedule
// (`workingDays`) minus the days off (`daysOff`). The Timesheet and the
// rules read them through these helpers, never on their own.

/** Monday to Friday, by `Date.getDay()`: the default working days. */
export const WORK_WEEK = [1, 2, 3, 4, 5];

/** A day off, or a range of them: ISO dates, `end` included. */
export interface DayOff {
  start: string;
  end: string;
}

/** What `isWorkingDay` reads (`Preferences` has both). */
export interface WorkCalendar {
  /** Weekdays worked, 0 = Sunday … 6 = Saturday. */
  workingDays: readonly number[];
  daysOff: readonly DayOff[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isIsoDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  ISO_DATE.test(value) &&
  isoDate(parseIsoDate(value)) === value;

/**
 * Coerces untrusted input into days off: valid dates only, `end` never
 * before `start` (swapped), sorted, duplicates dropped.
 */
export function normalizeDaysOff(value: unknown): DayOff[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: DayOff[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { start, end = start } = item as Partial<DayOff>;
    if (!isIsoDate(start) || !isIsoDate(end)) continue;
    const range = start <= end ? { start, end } : { start: end, end: start };
    const id = `${range.start}/${range.end}`;
    if (seen.has(id)) continue;
    seen.add(id);
    result.push(range);
  }
  return result.sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
}

/**
 * The user's days off with `start` to `end` (both counted) off too: as they
 * were when every day of it already is, so marking a day twice changes
 * nothing.
 */
export function withDaysOff(
  daysOff: readonly DayOff[],
  start: string,
  end: string = start,
): DayOff[] {
  const range = start <= end ? { start, end } : { start: end, end: start };
  let day = range.start;
  while (day <= range.end && isDayOff(day, daysOff)) day = addDays(day, 1);
  if (day > range.end) return [...daysOff];
  return normalizeDaysOff([...daysOff, range]);
}

/**
 * The user's days off without `start` to `end` (both counted): a range
 * that covers part of it keeps the rest, one each side, so a day taken from
 * the middle of a week off splits it.
 */
export function withoutDaysOff(
  daysOff: readonly DayOff[],
  start: string,
  end: string = start,
): DayOff[] {
  const range = start <= end ? { start, end } : { start: end, end: start };
  return normalizeDaysOff(
    daysOff.flatMap((off) => {
      if (off.end < range.start || off.start > range.end) return [off];
      return [
        ...(off.start < range.start
          ? [{ start: off.start, end: addDays(range.start, -1) }]
          : []),
        ...(off.end > range.end
          ? [{ start: addDays(range.end, 1), end: off.end }]
          : []),
      ];
    }),
  );
}

/** Calendar days in a range, both ends counted. */
export const dayOffLength = (off: DayOff) =>
  isoDaysBetween(off.start, off.end) + 1;

/** Whether a day (ISO date) falls in any day off. */
export function isDayOff(day: string, daysOff: readonly DayOff[]) {
  return daysOff.some((off) => off.start <= day && day <= off.end);
}

/** A day off read from the calendar feed, with its event's title. */
export interface FeedDayOff extends DayOff {
  title: string;
}

/**
 * The calendar feed (Settings › Schedule › Days off; store `calendar.feed`):
 * the days its out-of-office events cover, as last read. The feed's URL
 * stays in main's keychain.
 */
export interface CalendarFeed {
  /** Whether a feed URL is stored. */
  connected: boolean;
  reading: boolean;
  /** When it was last read without error (epoch ms). */
  readAt: number | null;
  /** Why the last read failed; the days read before it stay. */
  error: string | null;
  daysOff: FeedDayOff[];
}

export const NO_CALENDAR_FEED: CalendarFeed = {
  connected: false,
  reading: false,
  readAt: null,
  error: null,
  daysOff: [],
};

/**
 * Preferences with the calendar feed's days added to the days off: what
 * every reader of working days gets, so a day out of office is one the
 * Timesheet, its drafts and the rules don't count.
 */
export function withFeedDaysOff<T extends WorkCalendar>(
  prefs: T,
  feed: readonly DayOff[],
): T {
  if (feed.length === 0) return prefs;
  return { ...prefs, daysOff: [...prefs.daysOff, ...feed] };
}

/**
 * What a day off is called on the Timesheet: its calendar event's title,
 * else "Day off"; null when the day isn't one.
 */
export function dayOffName(
  day: string,
  daysOff: readonly (DayOff & { title?: string })[],
) {
  const off = daysOff.find((range) => range.start <= day && day <= range.end);
  return off ? off.title || 'Day off' : null;
}

/** A worked weekday that isn't a day off. */
export function isWorkingDay(day: string, calendar: WorkCalendar) {
  return (
    calendar.workingDays.includes(parseIsoDate(day).getDay()) &&
    !isDayOff(day, calendar.daysOff)
  );
}

/**
 * Hours in a working day: the working hours range less the break
 * (`09:00`–`18:00` with 1h → 8). A range that ends before it starts runs
 * past midnight. The one length of a day: the Timesheet's target and the
 * rules' working day both read it.
 */
export function workingHoursPerDay(prefs: {
  workingHours: { start: string; end: string };
  breakMinutes: number;
}) {
  const from = clockHours(prefs.workingHours.start);
  const to = clockHours(prefs.workingHours.end);
  const span = to > from ? to - from : to + 24 - from;
  return Math.max(0, span - prefs.breakMinutes / 60);
}

/** The working days among `days`. */
export function countWorkingDays(
  days: readonly string[],
  calendar: WorkCalendar,
) {
  return days.filter((day) => isWorkingDay(day, calendar)).length;
}

/**
 * Working days from `from` to `to` (epoch ms), counting only the time that
 * falls on working days: Monday 10:00 to Thursday 10:00 is 3, and so is
 * Friday 10:00 to Wednesday 10:00 over a weekend. Each day counts in whole
 * (23 or 25 hours on DST days).
 */
export function workingDaysBetween(
  from: number,
  to: number,
  calendar: WorkCalendar,
) {
  if (to <= from) return 0;
  let total = 0;
  const date = new Date(from);
  date.setHours(0, 0, 0, 0);
  while (date.getTime() < to) {
    const start = date.getTime();
    const day = isoDate(date);
    date.setDate(date.getDate() + 1);
    const end = date.getTime();
    if (!isWorkingDay(day, calendar)) continue;
    const covered = Math.min(end, to) - Math.max(start, from);
    if (covered > 0) total += covered / (end - start);
  }
  return total;
}

/** Local midnight of a date, as epoch ms. */
export function dayStart(value: string) {
  return parseIsoDate(value).getTime();
}

/** Local midnight after a date, as epoch ms (23 or 25 hours on a DST change). */
export const dayEnd = (value: string) => dayStart(addDays(value, 1));

/**
 * The moment a date's clock reads `seconds` past midnight, as epoch ms: wall
 * time, so 09:00 stays 09:00 on a DST change.
 */
export function atClock(value: string, seconds: number) {
  const date = parseIsoDate(value);
  date.setHours(0, 0, seconds, 0);
  return date.getTime();
}

/** Seconds past midnight that the clock reads at `at` (epoch ms), local. */
export function clockSeconds(at: number) {
  const date = new Date(at);
  return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
}

/**
 * Calendar days from one ISO date to another, negative when `to` is
 * earlier; rounded, so a DST change's 23- or 25-hour day is still one.
 */
export const isoDaysBetween = (from: string, to: string) =>
  Math.round((dayStart(to) - dayStart(from)) / DAY_MS);

/** Whole calendar days from `from` to `to` (epoch ms), 0 at least. */
export const daysBetween = (from: number, to: number) =>
  Math.max(0, isoDaysBetween(dayOf(from), dayOf(to)));

/**
 * Time typed by a person, in seconds: `1h 30m`, `1h30`, `90m`, `1.5h`,
 * `1:30`, or bare minutes (`45`). Null when it can't be read.
 */
export function parseDuration(text: string): number | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;
  const clock = /^(\d+):([0-5]\d)$/.exec(value);
  if (clock) return (Number(clock[1]) * 60 + Number(clock[2])) * 60;
  if (/^\d+(\.\d+)?$/.test(value)) return Math.round(Number(value) * 60);
  const parts = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(value);
  if (!parts || (!parts[1] && !parts[2])) return null;
  return Math.round(Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60);
}

/**
 * Seconds rounded up to a whole number of `stepMinutes`, one step at least:
 * no worklog is saved in between steps. When rounding up would take more
 * than `room` (what the working day has left), down instead, so rounding
 * never takes a day past its working hours (one step still at least).
 */
export function roundToStep(
  seconds: number,
  stepMinutes: number,
  room = Number.POSITIVE_INFINITY,
) {
  const step = Math.max(1, stepMinutes) * 60;
  const up = Math.max(step, Math.ceil(seconds / step) * step);
  if (up <= room) return up;
  return Math.max(step, Math.floor(seconds / step) * step);
}

export interface Placed<T> {
  item: T;
  /** Hours from the day's midnight. */
  start: number;
  end: number;
  /** Side-by-side column within its overlap cluster, and how many there are. */
  lane: number;
  lanes: number;
}

/**
 * Lays out one day's timed items like a calendar: overlapping items share the
 * width in lanes; each cluster of overlaps uses as many lanes as it needs.
 * `minHours`: a block's least drawn height (a short one is drawn taller than
 * its time), so two whose boxes would touch go side by side too.
 */
export function placeInLanes<T>(
  items: { item: T; start: number; end: number }[],
  minHours = 0,
): Placed<T>[] {
  const reach = (entry: { start: number; end: number }) =>
    Math.max(entry.end, entry.start + minHours);
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const placed: Placed<T>[] = [];
  let cluster: Placed<T>[] = [];
  let clusterEnd = -Infinity;
  const laneEnds: number[] = [];

  const closeCluster = () => {
    const lanes = Math.max(1, ...cluster.map((p) => p.lane + 1));
    for (const p of cluster) p.lanes = lanes;
    placed.push(...cluster);
    cluster = [];
    laneEnds.length = 0;
  };

  for (const entry of sorted) {
    if (entry.start >= clusterEnd && cluster.length > 0) closeCluster();
    let lane = laneEnds.findIndex((end) => end <= entry.start);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = reach(entry);
    cluster.push({ ...entry, lane, lanes: 1 });
    clusterEnd = Math.max(
      cluster.length === 1 ? -Infinity : clusterEnd,
      reach(entry),
    );
  }
  if (cluster.length > 0) closeCluster();
  return placed;
}

/**
 * Back to back from `from` (hours), in start order, each its own row:
 * the stacked Week display, which ignores start times.
 */
export function stackInRows<T>(
  entries: { item: T; start: number }[],
  from: number,
  hours: (item: T) => number,
): Placed<T>[] {
  let cursor = from;
  return [...entries]
    .sort((a, b) => a.start - b.start)
    .map(({ item }) => {
      const start = Math.min(24, cursor);
      cursor = Math.min(24, start + hours(item));
      return { item, start, end: cursor, lane: 0, lanes: 1 };
    });
}

/**
 * One day's worklogs on the time grid, in hours from its midnight: in lanes,
 * or stacked from `from`; with their total seconds.
 */
export function placeDay<T extends { startedAt: number; seconds: number }>(
  date: string,
  worklogs: readonly T[],
  {
    stacked,
    from,
    minHours,
  }: {
    stacked: boolean;
    from: number;
    /** A block's least drawn height, in hours (`placeInLanes`). */
    minHours?: number;
  },
) {
  const midnight = dayStart(date);
  const end = dayEnd(date);
  const hours = (w: T) => w.seconds / 3600;
  const entries = worklogs
    .filter((w) => w.startedAt >= midnight && w.startedAt < end)
    .map((w) => {
      // By the clock, as the day's hour lines read (a DST day's too).
      const start = clockSeconds(w.startedAt) / 3600;
      return { item: w, start, end: Math.min(24, start + hours(w)) };
    });
  return {
    placed: stacked
      ? stackInRows(entries, from, hours)
      : placeInLanes(entries, minHours),
    total: entries.reduce((sum, e) => sum + e.item.seconds, 0),
  };
}

/**
 * The days a range covers: the day itself; the week's working weekdays
 * (Monday to Friday by default) plus any other day that has something on
 * it; or every day of the month.
 */
export function visibleDays(
  range: CalendarRange,
  date: string,
  startTimes: readonly number[],
  workingDays: readonly number[] = WORK_WEEK,
): string[] {
  if (range === 'day') return [date];
  if (range === 'month') return monthDays(date);
  const week = startOfWeek(date);
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const used = new Set(startTimes.map((time) => isoDate(new Date(time))));
  return days.filter(
    (day) => workingDays.includes(parseIsoDate(day).getDay()) || used.has(day),
  );
}

// Week-start-aware helpers for the renderer's calendars. The functions above
// stay Monday-based: worklog topics are keyed by ISO Monday and main syncs by
// them. A displayed week that starts on another day spans two Monday-weeks,
// so read every Monday `isoWeeksCovering` returns and merge.

/** The `weekStartsOn` day (0 = Sunday … 6 = Saturday) on or before a date. */
export function startOfWeekOn(value: string, weekStartsOn: number) {
  const weekday = (parseIsoDate(value).getDay() - weekStartsOn + 7) % 7;
  return addDays(value, -weekday);
}

/** The seven days of the displayed week containing a date. */
export function weekDaysOn(value: string, weekStartsOn: number) {
  const first = startOfWeekOn(value, weekStartsOn);
  return Array.from({ length: 7 }, (_, index) => addDays(first, index));
}

/** The first days of the week rows a month grid shows (4 to 6 rows). */
export function monthWeeksOn(value: string, weekStartsOn: number) {
  const days = monthDays(value);
  const weeks: string[] = [];
  for (
    let week = startOfWeekOn(days[0], weekStartsOn);
    week <= days[days.length - 1];
    week = addDays(week, 7)
  ) {
    weeks.push(week);
  }
  return weeks;
}

/** The ISO Mondays (worklog topic keys) whose weeks cover any of `days`. */
export function isoWeeksCovering(days: readonly string[]) {
  return [...new Set(days.map(startOfWeek))].sort();
}

/** The days a range's grid spans, before hiding empty weekend days. */
export function rangeDaysOn(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
) {
  if (range === 'day') return [date];
  if (range === 'month')
    return monthWeeksOn(date, weekStartsOn).flatMap((week) =>
      Array.from({ length: 7 }, (_, index) => addDays(week, index)),
    );
  return weekDaysOn(date, weekStartsOn);
}

/** The ISO Mondays whose worklogs a range needs, for any week start. */
export function weeksInRangeOn(
  range: CalendarRange,
  date: string,
  weekStartsOn: number,
) {
  return isoWeeksCovering(rangeDaysOn(range, date, weekStartsOn));
}

/**
 * `visibleDays` for any week start: the day itself; the displayed week's
 * working weekdays (Monday to Friday by default) plus any other day that has
 * something on it; or every day of the month.
 */
export function visibleDaysOn(
  range: CalendarRange,
  date: string,
  startTimes: readonly number[],
  weekStartsOn: number,
  workingDays: readonly number[] = WORK_WEEK,
): string[] {
  if (range !== 'week') return visibleDays(range, date, startTimes);
  const used = new Set(startTimes.map((time) => isoDate(new Date(time))));
  return weekDaysOn(date, weekStartsOn).filter(
    (day) => workingDays.includes(parseIsoDate(day).getDay()) || used.has(day),
  );
}

/** Hours from midnight of an `HH:MM` clock time (`09:30` → 9.5). */
export function clockHours(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  if (!Number.isFinite(hours)) return 0;
  return Math.min(24, Math.max(0, hours + (Number(minutes) || 0) / 60));
}

/** A default snooze time: when it ends (epoch ms). */
export interface SnoozeSlot {
  id: 'later' | 'tomorrow' | 'monday' | 'sprint';
  label: string;
  until: number;
}

/**
 * Later today, Tomorrow and Monday at the start of the work day
 * (`workStart`, hours), and Next sprint. "Next sprint" has no sprint data to
 * go on yet, so it is the Monday after next at the start of the work day
 * (two-week sprints starting on Mondays).
 */
export function snoozeSlots(now: number, workStart: number): SnoozeSlot[] {
  /** The start of the work day on a local ISO date. */
  const workStartOn = (day: string) => {
    const date = parseIsoDate(day);
    date.setHours(0, Math.round(workStart * 60), 0, 0);
    return date.getTime();
  };
  const today = isoDate(new Date(now));
  const slots: SnoozeSlot[] = [];
  // 16:00 today; later in the afternoon, three hours from now if still today.
  const laterToday = new Date(now);
  if (laterToday.getHours() < 15) {
    laterToday.setHours(16, 0, 0, 0);
  } else {
    laterToday.setTime(now + 3 * 3600 * 1000);
    laterToday.setMinutes(0, 0, 0);
  }
  if (isoDate(laterToday) === today) {
    slots.push({
      id: 'later',
      label: 'Later today',
      until: laterToday.getTime(),
    });
  }
  slots.push({
    id: 'tomorrow',
    label: 'Tomorrow',
    until: workStartOn(addDays(today, 1)),
  });
  const weekday = parseIsoDate(today).getDay();
  const mondayDay = addDays(today, (8 - weekday) % 7 || 7);
  slots.push({ id: 'monday', label: 'Monday', until: workStartOn(mondayDay) });
  slots.push({
    id: 'sprint',
    label: 'Next sprint',
    until: workStartOn(addDays(mondayDay, 7)),
  });
  return slots;
}

/** A day typed into a date's field (`2026-11-14`, `+3`, `3d`, `2w`), or null. */
export function typedDay(text: string, today: string): string | null {
  const value = text.trim().toLowerCase();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (iso) {
    const day = isoDate(
      new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])),
    );
    // Not a real day (`2026-02-30`): no.
    return Number(day.slice(8)) === Number(iso[3]) ? day : null;
  }
  const relative = /^\+?(\d{1,3})\s*([dw])?$/.exec(value);
  if (!relative) return null;
  const count = Number(relative[1]) * (relative[2] === 'w' ? 7 : 1);
  return addDays(today, count);
}
