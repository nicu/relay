import { parseIsoDate, type DayOff } from './calendar';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/**
 * Compact age for lists and cards: `now`, `40m`, `2h`, `4d`, `3w`, `1mo`,
 * `2y`. The units Jira's own "… ago" picks (react-intl's `selectUnit`), so
 * both read alike: rounded, and past a few days by calendar: anything from
 * an earlier month is months (29 Sep seen on 15 Oct: `1mo`, not `2w`), from
 * an earlier year years; weeks only within the same month.
 */
export function formatAge(at: number, now: number) {
  const elapsed = Math.max(0, now - at);
  if (elapsed < 45 * SECOND) return 'now';
  if (elapsed < 45 * MINUTE)
    return `${Math.max(1, Math.round(elapsed / MINUTE))}m`;
  if (elapsed < 22 * HOUR) return `${Math.round(elapsed / HOUR)}h`;
  if (elapsed < 5 * DAY) return `${Math.max(1, Math.round(elapsed / DAY))}d`;
  const then = new Date(at);
  const today = new Date(now);
  const years = today.getFullYear() - then.getFullYear();
  if (years > 0) return `${years}y`;
  const months = today.getMonth() - then.getMonth();
  if (months > 0) return `${months}mo`;
  return `${Math.max(1, Math.round(elapsed / WEEK))}w`;
}

/** File sizes: `820 B`, `14 KB`, `2.4 MB`. */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

const GB = 1024 * 1024 * 1024;

/** Sizes on disk, up to gigabytes: `480 KB`, `148 MB`, `1.2 GB`. */
export function formatStorageSize(bytes: number) {
  return bytes >= GB ? `${(bytes / GB).toFixed(1)} GB` : formatBytes(bytes);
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

/**
 * A short span with seconds: "8s", "1m 05s" (a run's time so far). Worklog
 * durations, in minutes, are `formatDuration` (calendar.ts).
 */
export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`;
}

/** `3 rules`, `1 rule`; `many` for irregular plurals (`2 matches`). */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** `plural` with the thousands grouped: `1,234 commits`. */
export function counted(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString()} ${n === 1 ? one : many}`;
}

/** Text as a sentence starts: its first letter upper case. */
export const sentenceCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "just now", "3 minutes ago", "2 hours ago", "yesterday". */
export function formatAgo(at: number, now: number) {
  // Never ahead: a window's `now` can lag a sync main just finished (its
  // ticker stalled while asleep or hidden), which is "just now", not "in 13
  // minutes".
  const seconds = Math.min(0, Math.round((at - now) / 1000));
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

const dayMonthFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const dayMonthYearFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * A day as `5 Oct`, without its weekday (a timeline's weeks); with `year`,
 * `5 Oct 2027`.
 */
export function formatDayMonth(
  at: number | Date,
  options: { year?: boolean } = {},
) {
  return (options.year ? dayMonthYearFormat : dayMonthFormat).format(at);
}

const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const monthFormat = new Intl.DateTimeFormat(undefined, { month: 'short' });

/**
 * `Tue 13`: a day's weekday and date. With `month`, `Tue 13 Jun`; with
 * `near`, the month only when it isn't `near`'s (`Thu 25 Jun`), and the
 * year when that isn't either (`Thu 25 Jun 2025`).
 */
export function formatShortDay(
  at: number | Date,
  options: { month?: boolean; near?: number | Date } = {},
) {
  const date = new Date(at);
  const near = new Date(options.near ?? at);
  const otherYear = date.getFullYear() !== near.getFullYear();
  const otherMonth = otherYear || date.getMonth() !== near.getMonth();
  return [
    weekdayFormat.format(date),
    date.getDate(),
    ...(options.month || otherMonth ? [monthFormat.format(date)] : []),
    ...(otherYear ? [date.getFullYear()] : []),
  ].join(' ');
}

/** A day as `Mon, 5 Oct`; with `year`, `Mon, 5 Oct 2025`. */
export function formatDay(at: number | Date, options: { year?: boolean } = {}) {
  return (options.year ? dayYearFormat : dayFormat).format(at);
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

/** `Mon, 22 Dec 2025`, or `Mon, 22 Dec 2025 – Fri, 2 Jan 2026`. */
export const formatDayOff = (off: DayOff) =>
  off.start === off.end
    ? formatDay(parseIsoDate(off.start), { year: true })
    : `${formatDay(parseIsoDate(off.start), { year: true })} – ${formatDay(parseIsoDate(off.end), { year: true })}`;

/** A short duration as a chat says it: "0.3s", "12s", "1m 05s". */
export function formatSeconds(ms: number) {
  return ms < 10_000 ? `${(ms / 1000).toFixed(1)}s` : formatElapsed(ms);
}

/** Words as a sentence lists them: "a", "a and b", "a, b and c". */
export function listed(items: readonly string[]) {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The folder all of `files` share ("frontend/orders"); none: null. */
export function commonFolder(files: readonly string[]): string | null {
  const folders = files.map((file) => file.split('/').slice(0, -1));
  if (folders.length === 0) return null;
  const first = folders[0];
  let depth = 0;
  while (
    depth < first.length &&
    folders.every((parts) => parts[depth] === first[depth])
  ) {
    depth++;
  }
  return depth > 0 ? first.slice(0, depth).join('/') : null;
}
