import { describe, expect, it } from 'vitest';
import {
  calendarGridDays,
  draggedDate,
  foldDay,
  issueSpan,
  issuesByDay,
  movedField,
  placedDate,
  moveCalendarCursor,
} from '../issue-calendar';
import { normalizeDisplay } from '../issue-display';

const week = calendarGridDays('week', '2026-11-04', 1);

describe('issueSpan', () => {
  it('is the due date alone without a start', () => {
    expect(issueSpan({ key: 'A-1', dueDate: '2026-11-05' })).toEqual({
      start: '2026-11-05',
      end: '2026-11-05',
    });
  });

  it('runs from the start date to the due date', () => {
    expect(
      issueSpan({ key: 'A-1', startDate: '2026-11-03', dueDate: '2026-11-05' }),
    ).toEqual({ start: '2026-11-03', end: '2026-11-05' });
  });

  it('ignores a start after the due date, and has none without a due date', () => {
    expect(
      issueSpan({ key: 'A-1', startDate: '2026-11-09', dueDate: '2026-11-05' }),
    ).toEqual({ start: '2026-11-05', end: '2026-11-05' });
    expect(issueSpan({ key: 'A-1', startDate: '2026-11-05' })).toBeNull();
  });
});

describe('issuesByDay', () => {
  it('puts each issue on every shown day of its span, in list order', () => {
    const byDay = issuesByDay(
      [
        { key: 'A-1', dueDate: '2026-11-04' },
        { key: 'A-2', startDate: '2026-10-30', dueDate: '2026-11-03' },
        { key: 'A-3', dueDate: '2026-11-04' },
        { key: 'A-4' },
        { key: 'A-5', dueDate: '2026-12-01' },
      ],
      week,
    );
    expect(week[0]).toBe('2026-11-02');
    expect(byDay.get('2026-11-02')?.map((i) => i.key)).toEqual(['A-2']);
    expect(byDay.get('2026-11-03')?.map((i) => i.key)).toEqual(['A-2']);
    expect(byDay.get('2026-11-04')?.map((i) => i.key)).toEqual(['A-1', 'A-3']);
    expect([...byDay.keys()].sort()).toEqual([
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
    ]);
  });
});

describe('foldDay', () => {
  it('shows every chip that fits, or one fewer and +N', () => {
    expect(foldDay([1, 2, 3], 3)).toEqual({ shown: [1, 2, 3], more: 0 });
    expect(foldDay([1, 2, 3, 4], 3)).toEqual({ shown: [1, 2], more: 2 });
    // Never nothing: one row at least, for the +N.
    expect(foldDay([1, 2], 0)).toEqual({ shown: [], more: 2 });
  });
});

describe('draggedDate', () => {
  it('moves the due date as far as the drop is from the pick-up', () => {
    expect(draggedDate('2026-11-05', '2026-11-05', '2026-11-09')).toBe(
      '2026-11-09',
    );
    // A span picked up on its start.
    expect(draggedDate('2026-11-05', '2026-11-03', '2026-11-01')).toBe(
      '2026-11-03',
    );
  });

  it('counts days across a change of clocks', () => {
    expect(draggedDate('2026-10-24', '2026-10-24', '2026-10-27')).toBe(
      '2026-10-27',
    );
  });
});

describe('moveCalendarCursor', () => {
  const counts: Record<string, number> = {
    '2026-11-04': 3,
    '2026-11-05': 1,
    '2026-11-11': 2,
  };
  const count = (day: string) => counts[day] ?? 0;

  it('steps a day with ← →, keeping the chip where it can', () => {
    expect(
      moveCalendarCursor({ day: '2026-11-04', index: 2 }, 'right', count),
    ).toEqual({ day: '2026-11-05', index: 0 });
    expect(
      moveCalendarCursor({ day: '2026-11-04', index: 2 }, 'left', count),
    ).toEqual({ day: '2026-11-03', index: 0 });
  });

  it('walks a day’s chips with ↑ ↓, then a week on', () => {
    const down = (day: string, index: number) =>
      moveCalendarCursor({ day, index }, 'down', count);
    expect(down('2026-11-04', 0)).toEqual({ day: '2026-11-04', index: 1 });
    expect(down('2026-11-04', 2)).toEqual({ day: '2026-11-11', index: 0 });
    expect(
      moveCalendarCursor({ day: '2026-11-11', index: 0 }, 'up', count),
    ).toEqual({ day: '2026-11-04', index: 2 });
  });
});

describe('the calendar’s display options', () => {
  it('keeps what is valid and defaults the rest', () => {
    expect(
      normalizeDisplay({ calendarRange: 'week', calendarEvents: false }),
    ).toMatchObject({ calendarRange: 'week', calendarEvents: false });
    expect(
      normalizeDisplay({ calendarRange: 'year', calendarEvents: 'yes' }),
    ).toMatchObject({ calendarRange: 'month', calendarEvents: true });
  });
});

describe('placing issues by another date', () => {
  const issue = {
    key: 'A-1',
    startDate: '2026-11-02',
    dueDate: '2026-11-05',
    createdAt: new Date(2026, 9, 30, 15).getTime(),
    updatedAt: new Date(2026, 10, 4, 9).getTime(),
  };

  it('puts it on that one day', () => {
    expect(issueSpan(issue, 'start')).toEqual({
      start: '2026-11-02',
      end: '2026-11-02',
    });
    expect(issueSpan(issue, 'created')).toEqual({
      start: '2026-10-30',
      end: '2026-10-30',
    });
    expect(issueSpan(issue, 'updated')?.start).toBe('2026-11-04');
    expect(issueSpan({ key: 'A-2' }, 'start')).toBeNull();
    expect(
      issuesByDay([issue], week, 'updated')
        .get('2026-11-04')
        ?.map((i) => i.key),
    ).toEqual(['A-1']);
  });

  it('moves the date that places it, and never one Jira sets', () => {
    expect(movedField('due')).toBe('duedate');
    expect(movedField('start')).toBe('startDate');
    expect(movedField('created')).toBeNull();
    expect(movedField('updated')).toBeNull();
    expect(placedDate(issue, 'start')).toBe('2026-11-02');
    expect(placedDate(issue, 'due')).toBe('2026-11-05');
  });

  it('keeps a valid choice and defaults the rest', () => {
    expect(normalizeDisplay({ calendarBy: 'updated' }).calendarBy).toBe(
      'updated',
    );
    expect(normalizeDisplay({ calendarBy: 'resolved' }).calendarBy).toBe('due');
  });
});
