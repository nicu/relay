import { describe, expect, it } from 'vitest';
import { parseIsoDate } from '../calendar';
import { workedOnKeys, workedOnRanges } from '../worked-on';

const at = (day: string, hour = 12) =>
  parseIsoDate(day).getTime() + hour * 3_600_000;

describe('workedOnRanges', () => {
  it('reads this week from its first day, this month and the one before', () => {
    // Tuesday 3 November 2026, weeks from Monday.
    expect(workedOnRanges('2026-11-03', 1)).toEqual({
      week: { from: '2026-11-02', to: '2026-11-09' },
      month: { from: '2026-11-01', to: '2026-12-01' },
      lastMonth: { from: '2026-10-01', to: '2026-11-01' },
    });
  });

  it('starts the week on the day Settings says', () => {
    expect(workedOnRanges('2026-11-03', 0).week.from).toBe('2026-11-01');
  });
});

describe('workedOnKeys', () => {
  const ranges = workedOnRanges('2026-11-03', 1);
  const windows = Object.fromEntries(
    Object.entries(ranges).map(([window, { from, to }]) => [
      window,
      { start: parseIsoDate(from).getTime(), end: parseIsoDate(to).getTime() },
    ]),
  ) as Parameters<typeof workedOnKeys>[1];

  it('counts worklogs, status changes, comments, edits and assignments', () => {
    const keys = workedOnKeys(
      [
        { at: at('2026-11-02'), kind: 'worklog', issueKey: 'A-1' },
        { at: at('2026-11-03'), kind: 'status', issueKey: 'A-2' },
        { at: at('2026-11-01'), kind: 'comment', issueKey: 'A-3' },
        { at: at('2026-10-20'), kind: 'field', issueKey: 'A-4' },
        { at: at('2026-10-31'), kind: 'assigned', issueKey: 'A-5' },
      ],
      windows,
    );
    expect(keys).toEqual({
      week: ['A-1', 'A-2'],
      month: ['A-1', 'A-2', 'A-3'],
      lastMonth: ['A-4', 'A-5'],
    });
  });

  it('leaves out commits and signals with no issue, and names each issue once', () => {
    const keys = workedOnKeys(
      [
        { at: at('2026-11-03'), kind: 'commit', issueKey: 'A-1' },
        { at: at('2026-11-03'), kind: 'comment' },
        { at: at('2026-11-03', 9), kind: 'comment', issueKey: 'A-2' },
        { at: at('2026-11-03', 10), kind: 'worklog', issueKey: 'A-2' },
      ],
      windows,
    );
    expect(keys.week).toEqual(['A-2']);
  });
});
