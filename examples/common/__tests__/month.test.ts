// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { RelayApi } from '../../../src/shared/plugins/api';
import { mondaysOf, monthDays, monthTitle, readMonth } from '../month';

describe('A Timesheet month', () => {
  it('reads every week the days touch, a month’s edges too', () => {
    // November 2026: Sunday the 1st, Monday the 30th.
    const november = monthDays('2026-11-17');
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

  it('is every day of the month of any day in it, with its title', () => {
    const november = monthDays('2026-11-17');
    expect(november).toHaveLength(30);
    expect(november[0]).toBe('2026-11-01');
    expect(november.at(-1)).toBe('2026-11-30');
    expect(monthDays('2028-02-03')).toHaveLength(29);
    expect(monthTitle('2026-11-17')).toBe('November 2026');
    expect(() => monthDays('soon')).toThrow(/needs a date/);
  });

  it('reads the worklogs of each week it touches, once', async () => {
    const query = vi.fn(async (_name: string, { week }: { week: string }) => [
      { id: week },
    ]);
    const month = await readMonth(
      { query } as unknown as RelayApi,
      '2026-02-10',
    );
    expect(query.mock.calls.map(([, params]) => params.week)).toEqual([
      '2026-01-26',
      '2026-02-02',
      '2026-02-09',
      '2026-02-16',
      '2026-02-23',
    ]);
    expect(month.days).toHaveLength(28);
    expect(month.worklogs).toHaveLength(5);
  });
});
