import { describe, expect, it } from 'vitest';
import { MockWorklog, MockWorklogDraft } from '../../test/mocks/models.mock';
import {
  draftsOn,
  entryDay,
  entryIssues,
  gridKey,
  stepDate,
  weekSummaryHeading,
  weekTitle,
} from '../week-view';

const at = (day: number, hour = 10) => new Date(2026, 9, day, hour).getTime();

describe('weekTitle', () => {
  it('names a week by its first day', () => {
    // A Wednesday, in a week starting on Monday the 5th.
    const title = weekTitle('week', '2026-10-07', 1);
    expect(title).toMatch(/^Week of /);
    expect(title).toContain('5');
  });

  it('names a month with its year', () => {
    expect(weekTitle('month', '2026-10-07', 1)).toContain('2026');
  });
});

describe('stepDate', () => {
  it('steps by the range shown', () => {
    expect(stepDate('day', '2026-10-07', 1)).toBe('2026-10-08');
    expect(stepDate('week', '2026-10-07', -1)).toBe('2026-09-30');
    expect(stepDate('month', '2026-10-07', 1)).toBe('2026-11-07');
  });
});

describe('gridKey', () => {
  it('stays the same across a week’s days', () => {
    expect(gridKey('week', '2026-10-05', 1, false)).toBe(
      gridKey('week', '2026-10-09', 1, false),
    );
  });

  it('changes by the day on the day view, and with stacking', () => {
    expect(gridKey('day', '2026-10-05', 1, false)).not.toBe(
      gridKey('day', '2026-10-06', 1, false),
    );
    expect(gridKey('day', '2026-10-05', 1, false)).not.toBe(
      gridKey('day', '2026-10-05', 1, true),
    );
  });
});

describe('drafts and entries', () => {
  it('puts an entry on its local day', () => {
    expect(entryDay(MockWorklog({ startedAt: at(5, 23) }))).toBe('2026-10-05');
  });

  it('finds the drafts on the days asked for', () => {
    const inView = MockWorklogDraft({ startedAt: at(5) });
    const other = MockWorklogDraft({ startedAt: at(6) });
    expect(draftsOn([inView, other], ['2026-10-05'])).toEqual([inView]);
  });

  it('names each entry’s issue once', () => {
    const entries = [
      MockWorklog({ issueKey: 'PAY-1' }),
      MockWorklogDraft({ issueKey: 'PAY-1' }),
      MockWorklog({ issueKey: 'PAY-2' }),
    ];
    expect(entryIssues(entries)).toEqual(['PAY-1', 'PAY-2']);
  });
});

describe('weekSummaryHeading', () => {
  const today = '2026-10-07';

  it('names the period in view when it is the current one', () => {
    expect(weekSummaryHeading('day', today, today, 1)).toBe('Today');
    expect(weekSummaryHeading('week', '2026-10-05', today, 1)).toBe(
      'This week',
    );
    expect(weekSummaryHeading('month', '2026-10-30', today, 1)).toBe(
      'This month',
    );
  });

  it('else says which', () => {
    expect(weekSummaryHeading('week', '2026-09-28', today, 1)).toBe('Week');
    expect(weekSummaryHeading('month', '2026-09-28', today, 1)).not.toBe(
      'This month',
    );
    expect(weekSummaryHeading('day', '2026-10-06', today, 1)).not.toBe('Today');
  });
});
