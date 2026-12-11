// A Timesheet month as the plugins Relay ships read it (Invoice: its
// invoice and its CSV): its days, its title, and the user's worklogs in it.
// Bundled into each plugin that imports it; nothing here but `relay` and
// the app's own pure calendar helpers (src/shared/calendar), bundled in too.

import {
  dayOf,
  monthDays as daysOfMonth,
  startOfWeek,
} from '../../src/shared/calendar';
import type { RelayApi } from '../../src/shared/plugins/api';

/** A local date as YYYY-MM-DD. */
export const localDay = (time: number) => dayOf(time);

/**
 * The Mondays (YYYY-MM-DD) of the weeks these days fall in: worklogs are
 * read a Monday-to-Sunday week at a time, and a month's first and last
 * days, or a week starting on Sunday, reach into weeks around it.
 */
export function mondaysOf(days: readonly string[]) {
  return [...new Set(days.map(startOfWeek))].sort();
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
  return daysOfMonth(`${date.slice(0, 7)}-01`);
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
