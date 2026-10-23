// Out-of-office days from an iCalendar feed (docs/settings.md › Days off).
// An event counts when the calendar marks it out of office (Outlook's
// busy status OOF) or its title says so (Google's feeds carry no type), and
// a day counts when the event covers all of its working hours.

import ICAL from 'ical.js';
import {
  addDays,
  clockHours,
  HOUR_MS,
  isoDate,
  parseIsoDate,
  type FeedDayOff,
} from '../../shared/calendar';

/** Titles that say out of office, in any case, as whole words. */
const OUT_OF_OFFICE =
  /\b(out of (the )?office|ooo|vacation|holidays?|annual leave|leave|pto|time off|days? off|sick)\b/i;

/** How far from today occurrences are read: drafts are for recent months. */
const PAST_DAYS = 366;
const FUTURE_DAYS = 366;
/** A guard against endless rules (every minute, no end). */
const MAX_OCCURRENCES = 2000;

export class NotAFeedError extends Error {}

interface Occurrence {
  title: string;
  allDay: boolean;
  /** All-day: the first day and the day after the last (ISO dates). */
  startDay: string;
  endDay: string;
  /** Timed: epoch ms. */
  start: number;
  end: number;
}

const isOutOfOffice = (event: ICAL.Event) => {
  const component = event.component;
  if (component.getFirstPropertyValue('status') === 'CANCELLED') return false;
  const busy = component.getFirstPropertyValue('x-microsoft-cdo-busystatus');
  if (busy === 'OOF') return true;
  return OUT_OF_OFFICE.test(event.summary ?? '');
};

const occurrence = (
  event: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time,
): Occurrence => ({
  title: event.summary?.trim() || 'Out of office',
  allDay: start.isDate,
  startDay: start.toString().slice(0, 10),
  endDay: end.toString().slice(0, 10),
  start: start.toJSDate().getTime(),
  end: end.toJSDate().getTime(),
});

/** Every out-of-office occurrence between `from` and `to`. */
function occurrences(text: string, from: ICAL.Time, to: ICAL.Time) {
  let root: ICAL.Component;
  try {
    root = new ICAL.Component(ICAL.parse(text));
  } catch {
    throw new NotAFeedError();
  }
  if (root.name !== 'vcalendar') throw new NotAFeedError();
  for (const zone of root.getAllSubcomponents('vtimezone')) {
    ICAL.TimezoneService.register(zone);
  }

  // A moved or changed occurrence is its own VEVENT with the series' UID.
  const series = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  const single: ICAL.Event[] = [];
  for (const component of root.getAllSubcomponents('vevent')) {
    const event = new ICAL.Event(component);
    if (event.isRecurrenceException()) exceptions.push(event);
    else if (event.isRecurring()) series.set(event.uid, event);
    else single.push(event);
  }
  for (const exception of exceptions) {
    const parent = series.get(exception.uid);
    if (parent) parent.relateException(exception);
    else single.push(exception);
  }

  const found: Occurrence[] = [];
  for (const event of single) {
    if (!event.startDate || !isOutOfOffice(event)) continue;
    const end = event.endDate ?? event.startDate;
    if (end.compare(from) < 0 || event.startDate.compare(to) > 0) continue;
    found.push(occurrence(event, event.startDate, end));
  }
  for (const event of series.values()) {
    const expansion = event.iterator();
    for (let count = 0; count < MAX_OCCURRENCES; count++) {
      const next = expansion.next();
      if (!next || next.compare(to) > 0) break;
      const details = event.getOccurrenceDetails(next);
      if (details.endDate.compare(from) < 0) continue;
      if (!isOutOfOffice(details.item)) continue;
      found.push(occurrence(details.item, details.startDate, details.endDate));
    }
  }
  return found;
}

/** The days an occurrence takes out: whole days, or days whose hours it covers. */
function daysOf(
  item: Occurrence,
  workingHours: { start: string; end: string },
): string[] {
  const days: string[] = [];
  if (item.allDay) {
    // DTEND is the day after; an event without one is its start day.
    const last =
      item.endDay > item.startDay ? addDays(item.endDay, -1) : item.startDay;
    for (let day = item.startDay; day <= last; day = addDays(day, 1)) {
      days.push(day);
    }
    return days;
  }
  const from = clockHours(workingHours.start);
  const to = clockHours(workingHours.end);
  // A range that ends before it starts runs past midnight.
  const span = (to > from ? to - from : to + 24 - from) * HOUR_MS;
  const last = isoDate(new Date(item.end));
  for (
    let day = isoDate(new Date(item.start));
    day <= last;
    day = addDays(day, 1)
  ) {
    const workStart = parseIsoDate(day).getTime() + from * HOUR_MS;
    if (item.start <= workStart && workStart + span <= item.end) {
      days.push(day);
    }
  }
  return days;
}

/**
 * The out-of-office days in an iCalendar feed, a year either side of `now`,
 * as ranges of consecutive days under one title, sorted. Throws
 * `NotAFeedError` when `text` isn't a calendar.
 */
export function outOfOfficeDays(
  text: string,
  options: { workingHours: { start: string; end: string }; now?: number },
): FeedDayOff[] {
  const today = isoDate(new Date(options.now ?? Date.now()));
  const from = ICAL.Time.fromDateString(addDays(today, -PAST_DAYS));
  const to = ICAL.Time.fromDateString(addDays(today, FUTURE_DAYS));

  // Each day once, under the first title that took it.
  const titles = new Map<string, string>();
  for (const item of occurrences(text, from, to)) {
    for (const day of daysOf(item, options.workingHours)) {
      if (!titles.has(day)) titles.set(day, item.title);
    }
  }

  const ranges: FeedDayOff[] = [];
  for (const day of [...titles.keys()].sort()) {
    const title = titles.get(day) ?? '';
    const previous = ranges.at(-1);
    if (
      previous &&
      previous.title === title &&
      addDays(previous.end, 1) === day
    ) {
      previous.end = day;
    } else {
      ranges.push({ start: day, end: day, title });
    }
  }
  return ranges;
}
