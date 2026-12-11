// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { formatDuration } from '../../../src/shared/format';
import {
  issueCell,
  LAYOUT,
  paginate,
  reportFileName,
  reportHtml,
  reportSeconds,
  rowLines,
  totalsByIssue,
  type IssueTotal,
  type ReportWorklog,
} from '../report';

const at = (day: string, hour = 10) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, hour).getTime();
};

const log = (
  issueKey: string,
  day: string,
  hours: number,
  issueSummary = `${issueKey} summary`,
): ReportWorklog => ({
  issueKey,
  issueSummary,
  startedAt: at(day),
  seconds: hours * 3600,
});

describe('Work report', () => {
  it('sums time by issue on the days shown, the most first', () => {
    const worklogs = [
      log('INS-217', '2026-11-03', 2, '[AdminUI] Request member context'),
      log('INS-178', '2026-11-03', 2, 'BackOffice Sales UI'),
      log('INS-178', '2026-11-04', 2, 'BackOffice Sales UI'),
      log('INS-206', '2026-11-04', 0.5, 'Terms & <Checkout>'),
      // Shown in the grid's spill-over, not in the month: left out.
      log('INS-999', '2026-10-31', 8),
    ];
    const days = ['2026-11-03', '2026-11-04'];
    const totals = totalsByIssue(worklogs, days);
    expect(totals.map(issueCell)).toEqual([
      '[INS-178]: BackOffice Sales UI',
      '[INS-217]: [AdminUI] Request member context',
      '[INS-206]: Terms & <Checkout>',
    ]);
    expect(totals.map((total) => formatDuration(total.seconds))).toEqual([
      '4h',
      '2h',
      '30m',
    ]);
  });

  it('draws Issue | Duration, a row per issue, the total last, escaped', () => {
    const totals: IssueTotal[] = [
      { key: 'INS-178', summary: 'BackOffice Sales UI', seconds: 13.75 * 3600 },
      { key: 'INS-206', summary: 'Terms & <Checkout>', seconds: 1800 },
      { key: 'INS-1', summary: '  ', seconds: 600 },
    ];
    const html = reportHtml(totals, 'November 2026');
    expect(html).toContain('<th>Issue</th><th class="duration">Duration</th>');
    expect(html).toContain('[INS-178]: BackOffice Sales UI');
    expect(html).toContain('13h 45m');
    expect(html).toContain('[INS-206]: Terms &amp; &lt;Checkout&gt;');
    expect(html).toContain('[INS-1]: Unknown issue');
    expect(html).toMatch(/<td>Total<\/td><td class="duration">14h 25m<\/td>/);
    expect(html).toContain('November 2026');
    expect(html).toContain('Page 1 of 1');
    expect(html).not.toMatch(/<script/i);
  });

  it('gives a long summary two lines and splits rows onto A4 pages, the total with the last', () => {
    expect(rowLines('[A-1]: short')).toBe(1);
    expect(rowLines(`[A-1]: ${'x'.repeat(LAYOUT.lineChars)}`)).toBe(2);
    expect(paginate([])).toEqual([[]]);
    const many = paginate(Array.from({ length: 80 }, () => 1 as const));
    expect(many.length).toBeGreaterThan(2);
    expect(many.flat()).toEqual(Array.from({ length: 80 }, (_, i) => i));
    // Later pages hold more: no title there.
    expect(many[1]!.length).toBeGreaterThan(many[0]!.length);
    // Tall rows take more room: fewer fit.
    const tall = paginate(Array.from({ length: 80 }, () => 2 as const));
    expect(tall[0]!.length).toBeLessThan(many[0]!.length);
    // A full first page leaves the total a page of its own.
    const full = many[0]!.length;
    const ones = (length: number) => Array.from({ length }, () => 1 as const);
    expect(paginate(ones(full))).toHaveLength(2);
    expect(paginate(ones(full)).at(-1)).toEqual([]);
    expect(paginate(ones(full - 1))).toHaveLength(1);
    const html = reportHtml(
      Array.from({ length: 80 }, (_, i) => ({
        key: `A-${i}`,
        summary: 'Work',
        seconds: 3600,
      })),
      'November 2026',
    );
    expect(html.match(/class="page"/g)).toHaveLength(many.length);
    expect(html).toContain(`Page ${many.length} of ${many.length}`);
    expect(html).toContain('80h');
  });

  it('writes each row to the minute as the app does, and totals what the rows show', () => {
    const second = (issueKey: string, seconds: number): ReportWorklog => ({
      issueKey,
      issueSummary: issueKey,
      startedAt: at('2026-11-03'),
      seconds,
    });
    // Three issues of 1m 40s each: rows of 2m, so the total is 6m, not 5m.
    const totals = totalsByIssue(
      [second('A-1', 100), second('A-2', 100), second('A-3', 100)],
      ['2026-11-03'],
    );
    expect(totals.map((total) => total.seconds)).toEqual([120, 120, 120]);
    expect(reportSeconds(totals)).toBe(360);
    const html = reportHtml(totals, 'November 2026');
    expect(html).toMatch(/<td>Total<\/td><td class="duration">6m<\/td>/);
    // Rows and total read as everywhere else in Relay.
    const padded = reportHtml(
      [{ key: 'A-1', summary: 'Work', seconds: 65 * 60 }],
      'November 2026',
    );
    expect(padded).toContain('<td class="duration">1h 05m</td>');
    // A caller's raw seconds are still rounded per row before summing.
    expect(
      reportSeconds([
        { key: 'A-1', summary: '', seconds: 100 },
        { key: 'A-2', summary: '', seconds: 100 },
      ]),
    ).toBe(240);
  });

  it('names the file after the month', () => {
    expect(reportFileName('2026-11-17')).toBe('work-report-2026-11.pdf');
  });
});
