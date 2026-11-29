// What a feature declares its preferences and Settings rows with
// (docs/settings.md › Registry): `preference` and `settingRow`, and the
// coercions their reads share. Each feature's `preferences.ts` and
// `settings-rows.ts` use them; src/shared/settings.ts collects them. This
// file loads no feature and nothing that loads settings.ts.

import type { SettingRow, SettingsSectionId } from './settings';

/** "HH:MM", local time. */
export type ClockTime = string;

export interface TimeRange {
  start: ClockTime;
  end: ClockTime;
}

/** One preference: its default, where it's kept, and how a stored one reads. */
export interface Preference<T> {
  /** Today's behaviour: a fresh install changes nothing. */
  default: T;
  /** Where it's kept (`PREFERENCE_SCOPE`): app.db, or the account's database. */
  scope: 'app' | 'account';
  /**
   * App-wide before each account had its own (`ONCE_APP_WIDE`): an
   * account's copy from before accounts doesn't hold it as it is now.
   */
  onceAppWide?: true;
  /**
   * Coerces untrusted input (stored JSON, IPC params) into a valid value:
   * `value` is what's stored under its key, `stored` everything stored
   * (old keys renamed), for a read that takes in what came before it, and
   * `fallback` its default.
   */
  read(
    value: unknown,
    context: { stored: Readonly<Record<string, unknown>>; fallback: T },
  ): T;
}

/** A preference, its type given explicitly so unions stay exact. */
export const preference = <T>(definition: Preference<T>): Preference<T> =>
  definition;

/** A Settings row and where it goes in the layout (settings.ts › SETTINGS). */
export interface PlacedSettingRow extends SettingRow {
  section: SettingsSectionId;
  /** Its group's id in the layout: `<section>.<slug>`. */
  group: string;
  /** Its place in the group (10, 20, …): rows from several features interleave by it. */
  order: number;
}

export const settingRow = (row: PlacedSettingRow): PlacedSettingRow => row;

// ── Coercions ─────────────────────────────────────────────────────────────

export const isTime = (value: unknown): value is ClockTime =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export const oneOf = <T>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T => (options.includes(value as T) ? (value as T) : fallback);

export const bool = (value: unknown, fallback: boolean) =>
  typeof value === 'boolean' ? value : fallback;

export function range(value: unknown, fallback: TimeRange): TimeRange {
  const v = (value ?? {}) as Partial<TimeRange>;
  return {
    start: isTime(v.start) ? v.start : fallback.start,
    end: isTime(v.end) ? v.end : fallback.end,
  };
}

/** A 0 to 100 level (a contrast), whole, else the default. */
export const level = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : fallback;

/** Weekdays (0 = Sunday … 6 = Saturday), each once, in order; else `fallback`. */
export const days = (value: unknown, fallback: number[]) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value.filter(
            (d): d is number => Number.isInteger(d) && d >= 0 && d <= 6,
          ),
        ),
      ].sort()
    : fallback;
