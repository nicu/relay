import { describe, expect, it } from 'vitest';
import { issuesViewBody, shownViewMode } from '../issuesView';

const base: Parameters<typeof issuesViewBody>[0] = {
  phase: 'content',
  read: { status: 'ready', data: [] },
  mode: 'list',
  timeline: false,
  releaseCalendar: false,
  total: 3,
  shown: 3,
  empty: { title: 'Nothing here', detail: 'Issues show up here.' },
  calendar: {
    grid: false,
    dayEmpty: false,
    title: 'Mon 24 Nov',
    undated: null,
  },
};

describe('shownViewMode', () => {
  it('shows the list for a layout the view does not offer', () => {
    const offers = { timeline: false, calendar: false };
    expect(shownViewMode('timeline', offers)).toBe('list');
    expect(shownViewMode('calendar', offers)).toBe('list');
    expect(shownViewMode('bugs' as 'list', offers)).toBe('list');
    expect(shownViewMode('board', offers)).toBe('board');
  });

  it('keeps an offered Timeline or Calendar', () => {
    const offers = { timeline: true, calendar: true };
    expect(shownViewMode('timeline', offers)).toBe('timeline');
    expect(shownViewMode('calendar', offers)).toBe('calendar');
  });
});

describe('issuesViewBody', () => {
  it('waits, with the loader once it is due', () => {
    expect(issuesViewBody({ ...base, phase: 'blank' })).toEqual({
      kind: 'wait',
      loader: false,
    });
    expect(issuesViewBody({ ...base, phase: 'loader' })).toEqual({
      kind: 'wait',
      loader: true,
    });
  });

  it('says why a failed read has nothing', () => {
    const body = issuesViewBody({
      ...base,
      read: { status: 'error', error: 'Offline' },
    });
    expect(body).toMatchObject({
      kind: 'message',
      message: {
        title: 'Couldn’t load issues',
        detail: 'Offline',
        tone: 'error',
      },
    });
  });

  it('draws the Timeline whatever the filters leave', () => {
    expect(
      issuesViewBody({ ...base, mode: 'timeline', timeline: true, shown: 0 }),
    ).toEqual({ kind: 'timeline' });
  });

  it('tells filtered-out apart from empty', () => {
    expect(issuesViewBody({ ...base, shown: 0 })).toMatchObject({
      kind: 'message',
      message: { title: 'No issues match these filters' },
    });
    expect(issuesViewBody({ ...base, total: 0, shown: 0 })).toMatchObject({
      kind: 'message',
      message: { title: 'Nothing here', tone: 'quiet' },
    });
  });

  it('draws the board, the list, and a calendar day as rows', () => {
    expect(issuesViewBody({ ...base, mode: 'board' })).toEqual({
      kind: 'board',
    });
    expect(issuesViewBody(base)).toEqual({ kind: 'list', day: false });
    expect(issuesViewBody({ ...base, mode: 'calendar' })).toEqual({
      kind: 'list',
      day: true,
    });
  });

  it('says so for an empty day and an undated grid', () => {
    expect(
      issuesViewBody({
        ...base,
        mode: 'calendar',
        calendar: { ...base.calendar, dayEmpty: true },
      }),
    ).toMatchObject({
      kind: 'message',
      message: { testId: 'calendar-day-empty', title: 'Nothing on Mon 24 Nov' },
    });
    expect(
      issuesViewBody({
        ...base,
        mode: 'calendar',
        calendar: {
          ...base.calendar,
          grid: true,
          undated: { title: 'No due dates' },
        },
      }),
    ).toMatchObject({ kind: 'message', message: { title: 'No due dates' } });
    expect(
      issuesViewBody({
        ...base,
        mode: 'calendar',
        calendar: { ...base.calendar, grid: true },
      }),
    ).toEqual({ kind: 'calendar' });
  });
});
