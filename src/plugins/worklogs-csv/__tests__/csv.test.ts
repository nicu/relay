// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildCsv,
  cell,
  duration,
  fileName,
  mondaysOf,
  monthDays,
  monthTitle,
  totalsByIssue,
  type CsvWorklog,
} from '../csv';

const at = (day: string, hour = 10) => {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, hour).getTime();
};

const log = (
  issueKey: string,
  day: string,
  hours: number,
  issueSummary = `${issueKey} summary`,
): CsvWorklog => ({
  issueKey,
  issueSummary,
  startedAt: at(day),
  seconds: hours * 3600,
});

describe('Export CSV', () => {
  it('sums time by issue on the days shown, the most first, and adds the total', () => {
    const worklogs = [
      log('INS-217', '2026-11-03', 2, '[AdminUI] Request member context'),
      log('INS-178', '2026-11-03', 2, 'BackOffice Sales UI'),
      log('INS-178', '2026-11-04', 2, 'BackOffice Sales UI'),
      log('INS-206', '2026-11-04', 0.5, 'Terms, conditions & "Checkout"'),
      // Shown in the grid's spill-over, not in the month: left out.
      log('INS-999', '2026-10-31', 8),
    ];
    const days = ['2026-11-03', '2026-11-04'];
    expect(buildCsv(totalsByIssue(worklogs, days))).toBe(
      [
        'Issue,Duration',
        '[INS-178]: BackOffice Sales UI,4h',
        '[INS-217]: [AdminUI] Request member context,2h',
        '"[INS-206]: Terms, conditions & ""Checkout""",30m',
        ',6h 30m',
        '',
      ].join('\n'),
    );
  });

  it('writes a header and a zero total when nothing was logged', () => {
    expect(buildCsv([])).toBe('Issue,Duration\n,0m\n');
  });

  it('reads every week the days touch, a month’s edges too', () => {
    // November 2026: Sunday the 1st, Monday the 30th.
    const november = Array.from(
      { length: 30 },
      (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`,
    );
    expect(mondaysOf(november)).toEqual([
      '2026-10-26',
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);
    // A week starting on Sunday spans two Monday weeks.
    expect(mondaysOf(['2026-11-01', '2026-11-02'])).toEqual([
      '2026-10-26',
      '2026-11-02',
    ]);
  });

  it('formats durations and cells as the Raycast export did', () => {
    expect(duration(4 * 3600)).toBe('4h');
    expect(duration(30 * 60)).toBe('30m');
    expect(duration(12.5 * 3600)).toBe('12h 30m');
    expect(duration(65 * 60)).toBe('1h 5m');
    expect(cell('plain')).toBe('plain');
    expect(cell('a\nb')).toBe('"a\nb"');
  });

  it('exports the whole month of any day in it, named after the month', () => {
    const november = monthDays('2026-11-17');
    expect(november).toHaveLength(30);
    expect(november[0]).toBe('2026-11-01');
    expect(november.at(-1)).toBe('2026-11-30');
    expect(monthDays('2028-02-03')).toHaveLength(29);
    expect(monthTitle('2026-11-17')).toBe('November 2026');
    expect(fileName('2026-11-17')).toBe('worklogs-2026-11.csv');
    expect(() => monthDays('soon')).toThrow(/needs a date/);
  });
});
