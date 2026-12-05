// A Timesheet month as the plugins Relay ships read it (Invoice: its
// invoice and its CSV): its days, its title, and the user's worklogs in it.
// Bundled into each plugin that imports it; nothing here but `relay`.

import type { RelayApi } from '../../src/shared/plugins/api';

/** A local date as YYYY-MM-DD. */
export function localDay(time: number) {
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * The Mondays (YYYY-MM-DD) of the weeks these days fall in: worklogs are
 * read a Monday-to-Sunday week at a time, and a month's first and last
 * days, or a week starting on Sunday, reach into weeks around it.
 */
export function mondaysOf(days: readonly string[]) {
  const mondays = days.map((day) => {
    const [year, month, date] = day.split('-').map(Number);
    const local = new Date(year, month - 1, date);
    local.setDate(local.getDate() - ((local.getDay() + 6) % 7));
    return localDay(local.getTime());
  });
  return [...new Set(mondays)].sort();
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Every day (YYYY-MM-DD) of the month this date is in. */
export function monthDays(date: string) {
  const [year, month] = date.split('-').map(Number);
  if (!year || !month || month > 12)
    throw new Error(`This needs a date in the month, not “${date}”.`);
  const length = new Date(year, month, 0).getDate();
  const prefix = date.slice(0, 7);
  return Array.from(
    { length },
    (_, i) => `${prefix}-${String(i + 1).padStart(2, '0')}`,
  );
}

/** `November 2026` for any day in it. */
export function monthTitle(date: string) {
  const [year, month] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${year}`;
}

/**
 * The month of this date: its days, and the user's worklogs of every week it
 * touches (some fall outside it: keep those on its `days`).
 */
export async function readMonth(relay: RelayApi, date: string) {
  const days = monthDays(date);
  const weeks = await Promise.all(
    mondaysOf(days).map((week) => relay.query('worklogs', { week })),
  );
  return { days, worklogs: weeks.flat() };
}
