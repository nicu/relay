const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Compact age for lists and cards: `now`, `40m`, `2h`, `4d`, `3w`. */
export function formatAge(at: number, now: number) {
  const elapsed = Math.max(0, now - at);
  if (elapsed < MINUTE) return 'now';
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`;
  return `${Math.floor(elapsed / WEEK)}w`;
}

/** File sizes: `820 B`, `14 KB`, `2.4 MB`. */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** How clock times read: `14:30` or `2:30 PM` (preference `timeFormat`). */
export type TimeFormat = '24h' | '12h';

const clockFormats = new Map<string, Intl.DateTimeFormat>();

function clockFormat(
  format: TimeFormat,
  parts: { weekday?: boolean; minutes?: boolean },
) {
  const key = `${format}:${parts.weekday ? 'w' : ''}:${parts.minutes === false ? '' : 'm'}`;
  let formatter = clockFormats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(undefined, {
      ...(parts.weekday ? { weekday: 'short' as const } : {}),
      ...(format === '12h'
        ? { hour: 'numeric' as const, hour12: true }
        : { hour: '2-digit' as const, hourCycle: 'h23' as const }),
      ...(parts.minutes === false && format === '12h'
        ? {}
        : { minute: '2-digit' as const }),
    });
    clockFormats.set(key, formatter);
  }
  return formatter;
}

/**
 * A clock time in the user's format: `14:30` / `2:30 PM`; with `weekday`,
 * `Tue 14:30`. With `minutes: false`, 12-hour times drop them (`2 PM`, for
 * hour labels); 24-hour times always keep them.
 */
export function formatClock(
  at: number | Date,
  format: TimeFormat,
  options: { weekday?: boolean; minutes?: boolean } = {},
) {
  return clockFormat(format, options).format(at);
}

/** An `HH:MM` preference value in the user's format (`09:00` → `9:00 AM`). */
export function formatClockTime(value: string, format: TimeFormat) {
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date(2000, 0, 1, hours || 0, minutes || 0);
  return formatClock(date, format);
}

/** `3 rules`, `1 rule`; `many` for irregular plurals (`2 matches`). */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "just now", "3 minutes ago", "2 hours ago", "yesterday". */
export function formatAgo(at: number, now: number) {
  const seconds = Math.round((at - now) / 1000);
  if (Math.abs(seconds) < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const dayYearFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A day as `Mon, 5 Oct`; with `year`, `Mon, 5 Oct 2025`. */
export function formatDay(at: number | Date, options: { year?: boolean } = {}) {
  return (options.year ? dayYearFormat : dayFormat).format(at);
}

const shortDayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const shortDayYearFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * A date field's day (`2026-11-14`) as `14 Nov`, with the year when it isn't
 * this year's (`14 Nov 2027`).
 */
export function formatShortDay(day: string, now: number) {
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(year, month - 1, date);
  if (Number.isNaN(at.getTime())) return day;
  return (
    year === new Date(now).getFullYear() ? shortDayFormat : shortDayYearFormat
  ).format(at);
}

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * A day header: `Today`, `Yesterday`, then `Mon, 5 Oct`. With `otherYear`,
 * days outside this year add it (`Mon, 5 Oct 2025`).
 */
export function formatDayTitle(
  at: number,
  now: number,
  options: { otherYear?: boolean } = {},
) {
  const date = new Date(at);
  const today = new Date(now);
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (sameDay(date, today)) return 'Today';
  if (sameDay(date, yesterday)) return 'Yesterday';
  return formatDay(date, {
    year: options.otherYear && date.getFullYear() !== today.getFullYear(),
  });
}
