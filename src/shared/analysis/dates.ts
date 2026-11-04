// English dates and deadlines, resolved against when the text was sent, in
// the user's zone: `tomorrow`, `EOD`, `by Friday`, `next Tuesday`, `3 Nov`,
// `the 3rd`, `2026-11-03`, `3/11` (in the user's day/month order), `in 2
// working days`, `by 5pm`. Days are civil days (`YYYY-MM-DD`): the zone is
// read once, for the day `sentAt` falls on, and the rest is day arithmetic.
// Every pattern has bounded repeats only, so each runs in linear time.

import {
  DEADLINE_AFTER,
  DEADLINE_BEFORE,
  NEED_BEFORE,
  NUMBERS,
  UNTIL,
} from './lexicons/en';
import { spanOf, type Sentence } from './segment';
import type { AnalysisInput, DateOrder, FoundDate } from './types';

const DAY_MS = 86_400_000;

/** A civil day as days since 1970-01-01. */
const dayNumber = (y: number, m: number, d: number) =>
  Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);

const dayString = (n: number) =>
  new Date(n * DAY_MS).toISOString().slice(0, 10);

/** 0 = Sunday, as `workingDays`. */
const weekdayOf = (n: number) => new Date(n * DAY_MS).getUTCDay();

function civil(n: number) {
  const d = new Date(n * DAY_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

/** The day number, when y-m-d is a real day. */
function dayIf(y: number, m: number, d: number) {
  if (m < 1 || m > 12 || d < 1) return undefined;
  return d <= dayNumber(y, m + 1, 1) - dayNumber(y, m, 1)
    ? dayNumber(y, m, d)
    : undefined;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    };
    try {
      format = new Intl.DateTimeFormat('en-US', { ...options, timeZone });
    } catch {
      format = new Intl.DateTimeFormat('en-US', {
        ...options,
        timeZone: 'UTC',
      });
    }
    formats.set(timeZone, format);
  }
  return format;
}

/** The day `at` falls on in `timeZone` (UTC when the zone is unknown). */
function localDay(at: number, timeZone: string) {
  const parts = formatIn(timeZone).formatToParts(at);
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value);
  return dayNumber(part('year'), part('month'), part('day'));
}

interface Calendar {
  today: number;
  working: Set<number>;
  order: DateOrder;
}

function calendarOf(input: AnalysisInput): Calendar | undefined {
  if (!Number.isFinite(input.sentAt)) return undefined;
  return {
    today: localDay(input.sentAt, input.timeZone),
    working: new Set(input.workingDays.filter((d) => d >= 0 && d <= 6)),
    order: input.dateOrder,
  };
}

/** No working days set: every day counts. */
const isWorking = (cal: Calendar, n: number) =>
  cal.working.size === 0 || cal.working.has(weekdayOf(n));

function addWorkingDays(cal: Calendar, from: number, count: number) {
  let n = from;
  for (let i = 0; i < count; i++) {
    do n++;
    while (!isWorking(cal, n));
  }
  return n;
}

/**
 * Working days from the day the text was sent to `day` (`2026-11-06`): 0
 * for that day or earlier, 1 for the next working day, and so on.
 */
export function workingDaysUntil(input: AnalysisInput, day: string) {
  const cal = calendarOf(input);
  const [y, m, d] = day.split('-').map(Number);
  if (!cal) return undefined;
  const target = dayNumber(y, m, d);
  let count = 0;
  for (let n = cal.today + 1; n <= target && count < 366; n++) {
    if (isWorking(cal, n)) count++;
  }
  return count;
}

// --- Patterns ---------------------------------------------------------------

const MONTH = String.raw`(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b(?:\.(?=[ \t]))?`;
const ORDINAL = '(?:st|nd|rd|th)?';
const YEAR = String.raw`(?:,?[ \t]{1,3}(\d{4})\b)?`;
const WEEKDAY = String.raw`\b(?:(next|this|coming)[ \t]{1,3})?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thu(?:rs?)?|fri|sat|sun)\b`;
const IN_COUNT = String.raw`\b(in|within)[ \t]{1,3}(\d{1,2}|an?|one|two|three|four|five|six|seven|eight|nine|ten)[ \t]{1,3}(?:(working|business)[ \t]{1,3})?(days?|weeks?)\b`;
const RELATIVE = String.raw`\b(today|tonight|tomorrow|tmrw|eod|cob|eow|eom|end[ \t]of[ \t](?:the[ \t]|this[ \t])?(?:day|week|month)|(?:close|end)[ \t]of[ \t]business|(?:the[ \t])?day[ \t]after[ \t]tomorrow|next[ \t]week|next[ \t]month)\b`;

const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec';
const monthOf = (name: string) =>
  MONTHS.indexOf(name.slice(0, 3).toLowerCase()) / 3 + 1;

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

interface Raw {
  start: number;
  end: number;
  day?: number;
  time?: string;
  /** EOD, end of week…: a deadline by itself. */
  cued?: boolean;
  /** A weekday name: an absolute date right after it wins. */
  weekday?: boolean;
  /** `3/11` without a year: a date only after `on`, `by`… (not `1/2 of`). */
  loose?: boolean;
}

type Resolve = (m: RegExpExecArray, cal: Calendar) => Partial<Raw> | undefined;

/** A year for a date written without one: the nearest to the day sent. */
function nearestYear(cal: Calendar, m: number, d: number) {
  const { y } = civil(cal.today);
  let best: number | undefined;
  for (const year of [y, y + 1, y - 1]) {
    const n = dayIf(year, m, d);
    if (
      n !== undefined &&
      (best === undefined ||
        Math.abs(n - cal.today) < Math.abs(best - cal.today))
    ) {
      best = n;
    }
  }
  return best;
}

const yearOf = (text: string | undefined) =>
  text === undefined ? undefined : text.length === 2 ? 2000 + +text : +text;

function absolute(cal: Calendar, y: number | undefined, m: number, d: number) {
  return y === undefined ? nearestYear(cal, m, d) : dayIf(y, m, d);
}

function relative(word: string, cal: Calendar): Partial<Raw> | undefined {
  const w = word.toLowerCase().replace(/[ \t]/g, ' ');
  const { today } = cal;
  if (w === 'today' || w === 'tonight') return { day: today };
  if (w === 'tomorrow' || w === 'tmrw') return { day: today + 1 };
  if (w.endsWith('day after tomorrow')) return { day: today + 2 };
  if (w === 'eod' || w === 'cob' || w.endsWith('day') || w.endsWith('business'))
    return { day: today, cued: true };
  const monday = today - ((weekdayOf(today) + 6) % 7);
  if (w === 'next week') {
    return { day: addWorkingDays(cal, monday + 6, 1) };
  }
  if (w === 'eow' || w.endsWith('week')) {
    // The last working day left this week, else next week's.
    for (let n = monday + 6; n >= today; n--) {
      if (isWorking(cal, n)) return { day: n, cued: true };
    }
    for (let n = monday + 13; n > monday + 6; n--) {
      if (isWorking(cal, n)) return { day: n, cued: true };
    }
    return undefined;
  }
  const { y, m } = civil(today);
  if (w === 'next month') return { day: dayNumber(y, m + 1, 1) };
  return { day: dayNumber(y, m + 1, 1) - 1, cued: true };
}

function weekday(m: RegExpExecArray, cal: Calendar): Partial<Raw> | undefined {
  const [, which, name] = m;
  // Abbreviations only as written with a capital (`Fri`, not `sat down`).
  if (!name.toLowerCase().endsWith('day') && !/^[A-Z]/.test(name)) {
    return undefined;
  }
  const target = WEEKDAYS.indexOf(name.slice(0, 3).toLowerCase());
  const today = weekdayOf(cal.today);
  if (which?.toLowerCase() === 'next') {
    const nextMonday = cal.today - ((today + 6) % 7) + 7;
    return { day: nextMonday + ((target + 6) % 7), weekday: true };
  }
  return { day: cal.today + ((target - today + 7) % 7), weekday: true };
}

/** `in 3 days`, `within 2 working days` (a deadline by itself). */
function inCount(m: RegExpExecArray, cal: Calendar): Partial<Raw> {
  const [, preposition, count, working, unit] = m;
  const n = NUMBERS[count.toLowerCase()] ?? Number(count);
  const cued = preposition.toLowerCase() === 'within';
  if (unit.toLowerCase().startsWith('week')) {
    return { day: cal.today + 7 * n, cued };
  }
  return {
    day: working ? addWorkingDays(cal, cal.today, n) : cal.today + n,
    cued,
  };
}

function theNth(m: RegExpExecArray, cal: Calendar): Partial<Raw> | undefined {
  const d = Number(m[1]);
  const { y, m: month, d: todayDate } = civil(cal.today);
  const day =
    d >= todayDate
      ? dayIf(y, month, d)
      : dayIf(month === 12 ? y + 1 : y, (month % 12) + 1, d);
  return day === undefined ? undefined : { day };
}

function numeric(m: RegExpExecArray, cal: Calendar): Partial<Raw> | undefined {
  const [a, b] = [Number(m[1]), Number(m[2])];
  const [d, month] = cal.order === 'dmy' ? [a, b] : [b, a];
  const day = absolute(cal, yearOf(m[3]), month, d);
  return day === undefined ? undefined : { day, loose: m[3] === undefined };
}

function clock(hour: number, minute: number, half?: string) {
  let h = hour;
  if (half) {
    if (h < 1 || h > 12) return undefined;
    const pm = half.toLowerCase().startsWith('p');
    h = (h % 12) + (pm ? 12 : 0);
  }
  if (h > 23 || minute > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const PATTERNS: [RegExp, Resolve][] = [
  [
    /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g,
    (m) => {
      const day = dayIf(Number(m[1]), Number(m[2]), Number(m[3]));
      return day === undefined ? undefined : { day };
    },
  ],
  [
    /(?<![\w./-])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\w/-]|\.\d)/g,
    numeric,
  ],
  [/(?<![\w.])(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\w|\.\d)/g, numeric],
  [
    new RegExp(
      String.raw`\b(\d{1,2})${ORDINAL}(?:[ \t]{1,3}of)?[ \t]{1,3}${MONTH}${YEAR}`,
      'gi',
    ),
    (m, cal) => {
      const day = absolute(cal, yearOf(m[3]), monthOf(m[2]), Number(m[1]));
      return day === undefined ? undefined : { day };
    },
  ],
  [
    new RegExp(
      String.raw`\b${MONTH}[ \t]{1,3}(\d{1,2})${ORDINAL}\b${YEAR}`,
      'gi',
    ),
    (m, cal) => {
      if (m[1] === 'may') return undefined; // the verb, not the month
      const day = absolute(cal, yearOf(m[3]), monthOf(m[1]), Number(m[2]));
      return day === undefined ? undefined : { day };
    },
  ],
  [/\bthe[ \t]{1,3}(\d{1,2})(?:st|nd|rd|th)\b/gi, theNth],
  [new RegExp(WEEKDAY, 'gi'), weekday],
  [new RegExp(IN_COUNT, 'gi'), inCount],
  [new RegExp(RELATIVE, 'gi'), (m, cal) => relative(m[1], cal)],
  [
    /\b(\d{1,2})(?::(\d{2}))?[ \t]{0,2}(am|pm|a\.m\.|p\.m\.)(?![a-z])/gi,
    (m) => {
      const time = clock(Number(m[1]), Number(m[2] ?? 0), m[3]);
      return time ? { time } : undefined;
    },
  ],
  [
    /(?<![\w:.])([01]?\d|2[0-3]):([0-5]\d)(?![\w:])/g,
    (m) => ({ time: clock(Number(m[1]), Number(m[2])) }),
  ],
  [
    /\b(noon|midday|midnight)\b/gi,
    (m) => ({ time: m[1].toLowerCase() === 'midnight' ? '23:59' : '12:00' }),
  ],
];

// --- Finding ----------------------------------------------------------------

/** Every pattern's matches in a sentence, overlaps resolved (longest wins). */
function rawIn(sentence: Sentence, cal: Calendar) {
  const text = sentence.source.slice(sentence.start, sentence.end);
  const found: Raw[] = [];
  for (const [pattern, resolve] of PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const raw = resolve(m, cal);
      if (!raw || (raw.day === undefined && !raw.time)) continue;
      const start = sentence.start + m.index;
      found.push({ ...raw, start, end: start + m[0].length });
    }
  }
  // The longest first (`3rd November` over `the 3rd`); a sentence holds a
  // few dates, so a crafted one with thousands is cut short.
  found.sort(
    (a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start,
  );
  const kept: Raw[] = [];
  for (const raw of found.slice(0, 40)) {
    if (kept.some((k) => raw.start < k.end && raw.end > k.start)) continue;
    if (raw.loose && !afterPreposition(sentence, raw)) continue;
    kept.push(raw);
  }
  return kept.sort((a, b) => a.start - b.start);
}

const PREPOSITIONS = new Set(['on', 'by', 'before', 'until', 'till', 'due']);
const afterPreposition = (sentence: Sentence, raw: Raw) =>
  sentence.words
    .filter((w) => w.end <= raw.start)
    .slice(-2)
    .some((w) => PREPOSITIONS.has(w.lower) || w.lower === 'from');

/** Text between two spans is short and only spaces, commas or `at`/`on`. */
const joins = (sentence: Sentence, a: Raw, b: Raw, most: number) =>
  b.start >= a.end &&
  b.start - a.end <= most &&
  /^[ \t,]*(?:(?:at|on|by|before|until)[ \t]{1,3})?$/i.test(
    sentence.source.slice(a.end, b.start),
  );

/** A weekday then its date (`Friday, 6 Nov`) as one; times onto their day. */
function merge(sentence: Sentence, raws: Raw[]) {
  const days: Raw[] = [];
  for (const raw of raws.filter((r) => r.day !== undefined)) {
    const last = days[days.length - 1];
    if (last?.weekday && !raw.weekday && joins(sentence, last, raw, 3)) {
      days[days.length - 1] = { ...raw, start: last.start };
    } else days.push(raw);
  }
  const loose: Raw[] = [];
  for (const time of raws.filter((r) => r.day === undefined)) {
    const day = days.find(
      (d) =>
        !d.time &&
        (joins(sentence, d, time, 12) || joins(sentence, time, d, 12)),
    );
    if (!day) {
      loose.push(time);
      continue;
    }
    day.time = time.time;
    day.start = Math.min(day.start, time.start);
    day.end = Math.max(day.end, time.end);
  }
  return { days, loose };
}

/**
 * A deadline cue among the five words before or three after a span, or a
 * need among the two before (`needed today`, `need it tomorrow`).
 */
function cued(sentence: Sentence, raw: Raw) {
  const words = sentence.words;
  const before = words.filter((w) => w.end <= raw.start).slice(-5);
  const after = words.filter((w) => w.start >= raw.end).slice(0, 3);
  const at = before.length;
  return (
    raw.cued ||
    before.some(
      (w, i) =>
        DEADLINE_BEFORE.has(w.lower) &&
        !(w.lower === 'due' && before[i + 1]?.lower === 'to'),
    ) ||
    (at >= 2 &&
      before[at - 2].lower === 'later' &&
      before[at - 1].lower === 'than') ||
    after.some((w) => DEADLINE_AFTER.has(w.lower)) ||
    before.slice(-2).some((w) => NEED_BEFORE.has(w.lower))
  );
}

/** `until`, `till`, `til` right before a span: the end of a window. */
function windowEnd(sentence: Sentence, raw: Raw) {
  const before = sentence.words.filter((w) => w.end <= raw.start).at(-1);
  return !!before && UNTIL.has(before.lower);
}

/** Every date in the sentences, and the earliest with a deadline cue. */
export function findDates(
  sentences: Sentence[],
  input: AnalysisInput,
): { dates: FoundDate[]; due?: FoundDate } {
  const cal = calendarOf(input);
  if (!cal) return { dates: [] };
  const dates: FoundDate[] = [];
  let due: { date: FoundDate; key: string } | undefined;
  for (const sentence of sentences) {
    if (sentence.code) continue;
    const { days, loose } = merge(sentence, rawIn(sentence, cal));
    // A time alone is a date (the day sent) only as a deadline: `by 5pm`.
    // `until 11:30 AM` is a window (a check-out, opening hours), not one.
    const timed = loose
      .filter((t) => cued(sentence, t) && !windowEnd(sentence, t))
      .map((t) => ({ ...t, day: cal.today }));
    const all = [...days, ...timed].sort((a, b) => a.start - b.start);
    for (const raw of all) {
      const date: FoundDate = {
        day: dayString(raw.day!),
        evidence: spanOf(sentence, raw.start, raw.end),
      };
      if (raw.time) date.time = raw.time;
      dates.push(date);
      if (!cued(sentence, raw)) continue;
      const key = `${date.day} ${date.time ?? '99'}`;
      if (!due || key < due.key) due = { date, key };
    }
  }
  return { dates, due: due?.date };
}
