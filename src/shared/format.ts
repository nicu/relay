import { daysBetween, parseIsoDate, type DayOff } from './calendar';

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

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * `HH:MM`, 24 hours, from minutes past midnight: the machine-readable clock
 * of form values, preferences and the model's text (shown times use
 * `formatClock`).
 */
export const hhmm = (minutes: number) =>
  `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;

/** A moment's local `HH:MM`, 24 hours. */
export function hhmmAt(at: number | Date) {
  const date = new Date(at);
  return hhmm(date.getHours() * 60 + date.getMinutes());
}

/** An `HH:MM` preference value in the user's format (`09:00` → `9:00 AM`). */
export function formatClockTime(value: string, format: TimeFormat) {
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date(2000, 0, 1, hours || 0, minutes || 0);
  return formatClock(date, format);
}

// Durations read one way everywhere: compact units, the larger first, the
// smaller two digits after it (`1h 05m`, `45m`, `6h`, `1m 05s`, `8s`); whole
// days are words (`2 days`, `1 day`), since `2d` reads as a code in a
// sentence. A running timer's face is a clock (`1:42`, `clockLabel`).

/** A span in seconds, to the minute: `1h 05m`, `45m`, `6h`; under a minute, `40s`. */
export function formatDuration(seconds: number) {
  // Under a minute (a timer's short stretch): its seconds, never `0m`.
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))}s`;
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${String(rest).padStart(2, '0')}m` : `${hours}h`;
}

/** A span in minutes (a setting's choice): `5m`, `1h`, `1h 30m`. */
export const formatMinutes = (minutes: number) => formatDuration(minutes * 60);

/** Hours as a span: whole days in words (`2 days`), else `36h`, `4h`. */
export const formatHours = (hours: number) =>
  hours >= 24 && hours % 24 === 0
    ? plural(hours / 24, 'day')
    : formatDuration(hours * 3600);

/** A count of days: `1 day`, `12 days`. */
export const formatDays = (days: number) => plural(days, 'day');

/**
 * A day as a sentence says how long ago it was, by the calendar:
 * `today`, `yesterday`, `12 days ago`.
 */
export function formatDaysAgo(at: number, now: number) {
  const days = daysBetween(at, now);
  if (days === 0) return 'today';
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/**
 * A short span with seconds: "8s", "1m 05s" (a run's time so far). Worklog
 * durations, in seconds to the minute, are `formatDuration`.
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

/**
 * A name's two letters, for an avatar or a site's mark: its first and last
 * words' (`Ana Pop` → `AP`, `side-co` → `SC`), a one-word name's first two
 * (`acme` → `AC`), an address's first two digits (`127.0.0.1` → `12`).
 */
export function initials(name: string) {
  const trimmed = name.trim();
  if (/^[\d.]+$/.test(trimmed)) return trimmed.slice(0, 2);
  const words = trimmed.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters =
    words.length > 1
      ? words[0][0] + words[words.length - 1][0]
      : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** Text as a sentence starts: its first letter upper case. */
export const sentenceCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** Names that keep their capital inside a sentence (docs/copy.md › Casing). */
const PROPER =
  /^(Jira|Relay|Claude|ChatGPT|Codex|GitHub|Git|MCP|JQL|API|AI|Inbox|My work|Timesheet|Activity|Releases|Assistant|Triage|Errors|Captures|Settings)\b/;

/**
 * A title as the middle of a sentence: "Undo " + "Delete worklog" reads
 * "Undo delete worklog". Names, issue keys and acronyms keep their case.
 */
export const midSentence = (text: string) =>
  PROPER.test(text) || /^\p{Lu}[\p{Lu}\d-]/u.test(text)
    ? text
    : text.charAt(0).toLowerCase() + text.slice(1);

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

const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** One formatter per set of options, made once: the one way dates are drawn. */
function dateFormat(options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let formatter = dateFormats.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(undefined, options);
    dateFormats.set(key, formatter);
  }
  return formatter;
}

/**
 * A day as `5 Oct`, without its weekday (a timeline's weeks); with `year`,
 * `5 Oct 2027`. With `utc`, the day in UTC (a Jira date node's midnight).
 */
export function formatDayMonth(
  at: number | Date,
  options: { year?: boolean; utc?: boolean } = {},
) {
  return dateFormat({
    day: 'numeric',
    month: 'short',
    ...(options.year ? { year: 'numeric' } : {}),
    ...(options.utc ? { timeZone: 'UTC' } : {}),
  }).format(at);
}

/** A day's weekday: `Tue`; with `long`, `Tuesday`. */
export function formatWeekday(
  at: number | Date,
  options: { long?: boolean } = {},
) {
  return dateFormat({ weekday: options.long ? 'long' : 'short' }).format(at);
}

/**
 * A month's name: `Oct`; with `long`, `October`; with `year`, `October
 * 2026` (a month page's title).
 */
export function formatMonth(
  at: number | Date,
  options: { long?: boolean; year?: boolean } = {},
) {
  return dateFormat({
    month: options.long || options.year ? 'long' : 'short',
    ...(options.year ? { year: 'numeric' } : {}),
  }).format(at);
}

/**
 * A moment as a list row says it: `Mon, 5 Oct, 14:30`, in the user's clock
 * format (`timeFormat`).
 */
export function formatDayClock(at: number, format: TimeFormat) {
  return `${formatDay(at)}, ${formatClock(at, format)}`;
}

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
    formatWeekday(date),
    date.getDate(),
    ...(options.month || otherMonth ? [formatMonth(date)] : []),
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
