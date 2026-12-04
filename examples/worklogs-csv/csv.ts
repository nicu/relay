// The CSV itself: plain functions of the worklogs and the days, no `relay`.

import { localDay } from '../common/month';

/** What the CSV needs of a worklog (the `worklogs` query's rows have more). */
export interface CsvWorklog {
  issueKey: string;
  issueSummary: string;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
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

/** `worklogs-2026-11.csv` for any day in November 2026. */
export function fileName(date: string) {
  return `worklogs-${date.slice(0, 7)}.csv`;
}
