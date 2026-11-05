// The CSV itself: plain functions of the worklogs and the days, no `relay`.

/** What the CSV needs of a worklog (the `worklogs` query's rows have more). */
export interface CsvWorklog {
  issueKey: string;
  issueSummary: string;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
}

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

/** `4h`, `30m`, `12h 30m`: to the minute. */
export function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

/** A cell as CSV wants it: quoted when it holds a comma, a quote or a line break. */
export function cell(value: string) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export interface IssueTotal {
  key: string;
  summary: string;
  seconds: number;
}

/** Time per issue on these days, the most first (then by key). */
export function totalsByIssue(
  worklogs: readonly CsvWorklog[],
  days: readonly string[],
): IssueTotal[] {
  const shown = new Set(days);
  const totals = new Map<string, IssueTotal>();
  for (const worklog of worklogs) {
    if (!shown.has(localDay(worklog.startedAt))) continue;
    const total = totals.get(worklog.issueKey) ?? {
      key: worklog.issueKey,
      summary: worklog.issueSummary,
      seconds: 0,
    };
    total.seconds += worklog.seconds;
    totals.set(worklog.issueKey, total);
  }
  return [...totals.values()].sort(
    (a, b) => b.seconds - a.seconds || a.key.localeCompare(b.key),
  );
}

/** `Issue,Duration`, a row per issue (`[KEY]: Summary`), then the total. */
export function buildCsv(totals: readonly IssueTotal[]) {
  const sum = totals.reduce((all, total) => all + total.seconds, 0);
  const lines = [
    'Issue,Duration',
    ...totals.map(
      (total) =>
        `${cell(`[${total.key}]: ${total.summary.trim() || 'Unknown issue'}`)},${duration(total.seconds)}`,
    ),
    `,${duration(sum)}`,
  ];
  return `${lines.join('\n')}\n`;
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
    throw new Error(`Export CSV needs a date, not “${date}”.`);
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

/** `worklogs-2026-11.csv` for any day in November 2026. */
export function fileName(date: string) {
  return `worklogs-${date.slice(0, 7)}.csv`;
}
