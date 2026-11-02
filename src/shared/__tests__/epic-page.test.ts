import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import { dayStart } from '../calendar';
import { formatDayMonth } from '../format';
import {
  donePercent,
  epicDay,
  paceDetail,
  paceOf,
  paceText,
  shownEpicIssues,
} from '../epic-page';

const now = new Date(2026, 10, 1, 12).getTime();
const DRAFT = 'D-1';
const short = (day: string, year = false) =>
  formatDayMonth(dayStart(day), { year });

describe('shownEpicIssues', () => {
  it('keeps a draft the filters would hide', () => {
    const bug = MockIssue({ key: 'A-1', type: 'Bug' });
    const task = MockIssue({ key: 'A-2', type: 'Task' });
    const draft = MockIssue({ key: DRAFT, type: 'Task' });
    const shown = shownEpicIssues([bug, task, draft], { type: ['bug'] }, now);
    expect(shown.map((issue) => issue.key)).toEqual(['A-1', DRAFT]);
  });

  it('shows everything without filters, each once', () => {
    const draft = MockIssue({ key: DRAFT });
    expect(shownEpicIssues([draft], {}, now)).toEqual([draft]);
  });
});

describe('paceOf', () => {
  it('reads this pace with no people chosen', () => {
    expect(paceOf([], 'me')).toBe('this');
  });

  it('reads your pace with only you', () => {
    expect(paceOf(['me'], 'me')).toBe('your');
  });

  it('reads their pace otherwise', () => {
    expect(paceOf(['ana'], 'me')).toBe('their');
    expect(paceOf(['me', 'ana'], 'me')).toBe('their');
    expect(paceOf(['ana'], null)).toBe('their');
  });
});

describe('paceText', () => {
  const at = {
    kind: 'at' as const,
    day: '2026-11-24',
    finished: 4,
    left: 7,
    early: '2026-11-18',
    late: '2026-12-02',
  };

  it('gives the date and the range between the fastest and slowest weeks', () => {
    expect(paceText(at, 'this', now)).toBe(
      `At this pace: ${epicDay('2026-11-24', now)} (${short('2026-11-18')} – ${short('2026-12-02')})`,
    );
  });

  it('gives no range when every week was alike', () => {
    const even = { ...at, late: at.early };
    expect(paceText(even, 'your', now)).toBe(
      `At your pace: ${epicDay('2026-11-24', now)}`,
    );
  });

  it('gives only the earliest when a week did nothing, with another year’s year', () => {
    const open = { ...at, early: '2027-03-03', late: undefined };
    expect(paceText(open, 'their', now)).toContain(
      `(${short('2027-03-03', true)} at the earliest)`,
    );
  });

  it('says why there is no date', () => {
    expect(paceText({ kind: 'thin', finished: 1, left: 3 }, 'this', now)).toBe(
      'At this pace: too little done lately to give a date',
    );
    expect(paceText({ kind: 'stalled' }, 'this', now)).toBe(
      'At this pace: nothing done in the last 4 weeks',
    );
    expect(paceText({ kind: 'done' }, 'this', now)).toBe('All done');
    expect(paceText(null, 'this', now)).toBeUndefined();
  });
});

describe('paceDetail', () => {
  const unit = (amount: number) => `${amount} pts`;

  it('says what a date rests on', () => {
    const pace = {
      kind: 'at' as const,
      day: '2026-11-24',
      finished: 4,
      left: 7,
      early: '2026-11-18',
    };
    expect(paceDetail(pace, 'this', unit)).toBe(
      'Based on 4 issues done in the last 4 weeks; 7 pts left.',
    );
    expect(paceDetail(pace, 'their', unit)).toBe(
      'Based on 4 issues done in the last 4 weeks by the people chosen; 7 pts left.',
    );
  });

  it('says what a date would need', () => {
    expect(
      paceDetail({ kind: 'thin', finished: 1, left: 3 }, 'this', unit),
    ).toBe(
      'Based on 1 issue done in the last 4 weeks; 3 pts left. A date needs at least 3.',
    );
  });

  it('has nothing to add without a pace', () => {
    expect(paceDetail({ kind: 'done' }, 'this', unit)).toBeUndefined();
    expect(paceDetail(null, 'this', unit)).toBeUndefined();
  });
});

describe('donePercent', () => {
  it('rounds how far along an epic is', () => {
    expect(donePercent(0.5)).toBe('50%');
    expect(donePercent(0.666)).toBe('67%');
  });
});
