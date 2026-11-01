import { describe, expect, it } from 'vitest';
import { MockWorklog } from '../../../test/mocks/models.mock';
import { calendarDays, worklogPalette } from '../weekShape';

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

describe('worklogPalette', () => {
  it('publishes nothing with nothing selected', () => {
    expect(worklogPalette([])).toBeNull();
  });

  it('offers the selected worklogs’ issues, once each', () => {
    const first = MockWorklog({ issueKey: 'PAY-1' });
    const selection = worklogPalette([
      first,
      MockWorklog({ issueKey: 'PAY-1' }),
      MockWorklog({ issueKey: 'PAY-2' }),
    ]);
    expect(selection).toMatchObject({
      kinds: ['issue'],
      count: 3,
      key: 'PAY-1',
      title: first.issueSummary,
      issueKeys: ['PAY-1', 'PAY-2'],
    });
  });
});
