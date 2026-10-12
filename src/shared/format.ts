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
