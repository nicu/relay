// The work report: a month's time per issue as a PDF table (Issue |
// Duration, the most first, the total last), written as the app writes a
// span (`formatDuration`: `1h 05m`), each row to the minute and the total
// their sum. Plain functions of the
// worklogs and the days, no `relay`.
//
// The page lays itself out in whole A4s (`@page { margin: 0 }`, each page a
// 297 mm block), rows of known heights split onto pages here, so the
// viewer's pictures of each A4 (main's `pagePictures`) are the PDF's pages.

import { formatDuration } from '../../src/shared/format';
import { localDay } from '../common/month';
import { escapeHtml } from './template';

/** What the report needs of a worklog (the `worklogs` query's rows have more). */
export interface ReportWorklog {
  issueKey: string;
  issueSummary: string;
  /** Epoch milliseconds. */
  startedAt: number;
  seconds: number;
}

/** Seconds to the whole minute: what a row shows. */
const toMinute = (seconds: number) => Math.round(seconds / 60) * 60;

/**
 * The Total row's time: each issue's to the minute, as its row shows it,
 * then summed, so the rows always add up to the total.
 */
export const reportSeconds = (totals: readonly IssueTotal[]) =>
  totals.reduce((sum, total) => sum + toMinute(total.seconds), 0);

export interface IssueTotal {
  key: string;
  summary: string;
  seconds: number;
}

/** Time per issue on these days, each to the minute, the most first (then by key). */
export function totalsByIssue(
  worklogs: readonly ReportWorklog[],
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
  for (const total of totals.values()) total.seconds = toMinute(total.seconds);
  return [...totals.values()].sort(
    (a, b) => b.seconds - a.seconds || a.key.localeCompare(b.key),
  );
}

/** A row's Issue cell: `[KEY]: Summary`. */
export const issueCell = (total: IssueTotal) =>
  `[${total.key}]: ${total.summary.trim() || 'Unknown issue'}`;

/**
 * Heights in CSS pixels (96 per inch): an A4 is 1123 tall. A row whose text
 * may not fit one line gets two (and is cut after them), so each row's height
 * is known before it's drawn.
 */
export const LAYOUT = {
  /** The page's padding, top and bottom (18 mm). */
  padding: 68,
  /** The first page's title and month. */
  title: 76,
  /** A later page's running header. */
  running: 30,
  head: 30,
  row: 28,
  tallRow: 46,
  total: 34,
  footer: 26,
  /** The most characters a one-line Issue cell holds, with room to spare. */
  lineChars: 72,
} as const;

/** A4's height in CSS pixels, less a few for borders' rounding. */
const PAGE = 1123 - 6;

/** How many lines a row's Issue cell takes: 1, or 2 (cut after the second). */
export const rowLines = (text: string): 1 | 2 =>
  text.length <= LAYOUT.lineChars ? 1 : 2;

const rowHeight = (lines: 1 | 2) => (lines === 1 ? LAYOUT.row : LAYOUT.tallRow);

/**
 * The rows on each page, by index: as many as fit under the page's header
 * and the table's, the total row on the last page with its rows (a page of
 * its own when it doesn't fit). Never fewer than one page.
 */
export function paginate(lines: readonly (1 | 2)[]): number[][] {
  const room = (first: boolean) =>
    PAGE -
    2 * LAYOUT.padding -
    (first ? LAYOUT.title : LAYOUT.running) -
    LAYOUT.head -
    LAYOUT.footer;
  const pages: number[][] = [[]];
  let left = room(true);
  lines.forEach((one, index) => {
    const height = rowHeight(one);
    if (height > left && pages.at(-1)!.length) {
      pages.push([]);
      left = room(false);
    }
    pages.at(-1)!.push(index);
    left -= height;
  });
  if (LAYOUT.total > left) pages.push([]);
  return pages;
}

const STYLE = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; }
  body {
    color: #16181d;
    font: 9.5pt/18px -apple-system, BlinkMacSystemFont, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
    font-variant-numeric: tabular-nums;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page {
    width: 210mm;
    height: 297mm;
    padding: ${LAYOUT.padding}px 18mm;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    break-after: page;
  }
  .page:last-child { break-after: auto; }
  .title { height: ${LAYOUT.title}px; }
  h1 { margin: 0; font-size: 20pt; line-height: 34px; font-weight: 650; }
  .month { color: #5b6170; font-size: 11pt; line-height: 22px; }
  .running { height: ${LAYOUT.running}px; color: #8a90a0; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td {
    border: 1px solid #d9dce1;
    padding: 0 10px;
    vertical-align: middle;
    text-align: left;
  }
  th {
    height: ${LAYOUT.head}px;
    background: #eceef1;
    font-weight: 600;
  }
  td { height: ${LAYOUT.row}px; }
  tr.tall td { height: ${LAYOUT.tallRow}px; }
  .duration { width: 32mm; text-align: right; white-space: nowrap; }
  .line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .lines {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  tr.total td { height: ${LAYOUT.total}px; font-weight: 650; background: #f5f6f8; }
  .footer {
    margin-top: auto;
    height: ${LAYOUT.footer}px;
    padding-top: 8px;
    color: #8a90a0;
    font-size: 8.5pt;
    text-align: right;
  }
`;

/**
 * The report's page: a title and the month, then `Issue | Duration`, a row
 * per issue (`[KEY]: Summary`, the most time first), the total last, in as
 * many A4 pages as it takes, each numbered.
 */
export function reportHtml(totals: readonly IssueTotal[], month: string) {
  const cells = totals.map(issueCell);
  const lines = cells.map(rowLines);
  const pages = paginate(lines);
  const sum = reportSeconds(totals);
  const head = '<tr><th>Issue</th><th class="duration">Duration</th></tr>';
  const page = (rows: number[], index: number) => {
    const last = index === pages.length - 1;
    const body = rows
      .map((row) => {
        const tall = lines[row] === 2;
        return `<tr${tall ? ' class="tall"' : ''}><td><div class="${tall ? 'lines' : 'line'}">${escapeHtml(cells[row]!)}</div></td><td class="duration">${formatDuration(toMinute(totals[row]!.seconds))}</td></tr>`;
      })
      .join('');
    const total = last
      ? `<tr class="total"><td>Total</td><td class="duration">${formatDuration(sum)}</td></tr>`
      : '';
    const top =
      index === 0
        ? `<div class="title"><h1>Work report</h1><div class="month">${escapeHtml(month)}</div></div>`
        : `<div class="running">Work report · ${escapeHtml(month)}</div>`;
    return `<section class="page">${top}<table>${head}${body}${total}</table><div class="footer">Page ${index + 1} of ${pages.length}</div></section>`;
  };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Work report · ${escapeHtml(month)}</title>
<style>${STYLE}</style>
</head>
<body>${pages.map(page).join('')}</body>
</html>
`;
}

/** `work-report-2026-11.pdf` for any day in November 2026. */
export function reportFileName(date: string) {
  return `work-report-${date.slice(0, 7)}.pdf`;
}
