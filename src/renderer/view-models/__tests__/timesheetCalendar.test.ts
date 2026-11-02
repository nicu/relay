import { describe, expect, it } from 'vitest';
import { calendarDays } from '../timesheetCalendar';

describe('calendarDays', () => {
  it('marks today and labels each day with its date', () => {
    const [monday, tuesday] = calendarDays(
      ['2026-10-05', '2026-10-06'],
      '2026-10-06',
    );
    expect(monday.today).toBe(false);
    expect(monday.label).toMatch(/ 5$/);
    expect(tuesday.today).toBe(true);
  });
});
