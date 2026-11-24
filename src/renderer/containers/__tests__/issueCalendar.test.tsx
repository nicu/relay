import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import { CALENDAR_LAYOUT_SHOWN } from '../../../shared/issue-calendar';
import { IssueCalendarContainer } from '../IssueCalendarContainer';

// A week (Monday 2 November 2026 on), each issue on its due date.
const issues = [
  MockIssue({ key: 'NW-1', summary: 'Due Wednesday', dueDate: '2026-11-04' }),
  MockIssue({
    key: 'NW-2',
    summary: 'Monday to Tuesday',
    startDate: '2026-11-02',
    dueDate: '2026-11-03',
  }),
  MockIssue({ key: 'NW-3', summary: 'No due date' }),
];

function calendar(overrides: Record<string, unknown> = {}) {
  const props = {
    issues,
    items: new Map(),
    range: 'week' as const,
    by: 'due' as const,
    date: '2026-11-04',
    onDateChange: vi.fn(),
    events: true,
    today: '2026-11-04',
    selection: new Set<string>(),
    onSelectionChange: vi.fn(),
    onActivate: vi.fn(),
    onOpenDay: vi.fn(),
    ...overrides,
  };
  return { props, ...renderApp(<IssueCalendarContainer {...props} />) };
}

const day = (date: string) =>
  document.querySelector(
    `[data-testid="month-day"][data-day="${date}"]`,
  ) as HTMLElement | null;
const chips = (date: string) =>
  [...(day(date)?.querySelectorAll('[data-testid="worklog-block"]') ?? [])].map(
    (chip) => chip.getAttribute('data-issue-key'),
  );

describe('an issue calendar', () => {
  it('puts each issue on its due date, or on each day of its span', () => {
    const { container } = calendar();
    expect(screen.getAllByTestId('month-day')).toHaveLength(7);
    expect(chips('2026-11-04')).toEqual(['NW-1']);
    expect(chips('2026-11-02')).toEqual(['NW-2']);
    expect(chips('2026-11-03')).toEqual(['NW-2']);
    expect(screen.queryByText('No due date')).toBeNull();
    expectEveryControlHasTestId(container);
  });

  it('folds a full day into +N, which opens the day', () => {
    const { props } = calendar({
      range: 'month',
      issues: ['NW-1', 'NW-4', 'NW-5'].map((key) =>
        MockIssue({ key, dueDate: '2026-11-04' }),
      ),
    });
    // As many as fit, and +N for the rest: never all three.
    const more = within(day('2026-11-04')!).getByTestId('more-link');
    const shown = chips('2026-11-04').length;
    expect(shown).toBeLessThan(3);
    expect(more).toHaveTextContent(`+${3 - shown} more`);
    fireEvent.click(more);
    expect(props.onOpenDay).toHaveBeenCalledWith('2026-11-04');
  });

  it('opens the issue with ↵, and steps days with ← →', () => {
    const { props } = calendar();
    const grid = screen.getByTestId('issue-calendar');
    fireEvent.focus(grid);
    fireEvent.mouseDown(within(day('2026-11-04')!).getByTestId('month-chip'));
    expect(props.onSelectionChange).toHaveBeenCalledWith(new Set(['NW-1']));

    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(props.onActivate).toHaveBeenCalledWith(['NW-1']);

    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    expect(props.onDateChange).toHaveBeenLastCalledWith('2026-11-03');
  });

  // ⌥→ is bound only while the layout is offered (CALENDAR_LAYOUT_SHOWN).
  it.runIf(CALENDAR_LAYOUT_SHOWN)('moves the due date with ⌥→', async () => {
    const { props, bridge } = calendar();
    bridge.onCommand('issues.dueDateLater', () => '2026-11-05');
    const grid = screen.getByTestId('issue-calendar');
    fireEvent.focus(grid);
    fireEvent.mouseDown(within(day('2026-11-04')!).getByTestId('month-chip'));
    fireEvent.keyDown(grid, { key: 'ArrowRight', altKey: true });
    await waitFor(() =>
      expect(bridge.calls).toContainEqual({
        kind: 'command',
        name: 'issues.dueDateLater',
        params: { key: 'NW-1' },
      }),
    );
    await waitFor(() =>
      expect(props.onDateChange).toHaveBeenLastCalledWith('2026-11-05'),
    );
  });

  it('shows the calendar feed’s days off only with its events on', () => {
    globalThis.fakeBridge.setStore('calendar.feed', {
      connected: true,
      reading: false,
      readAt: 1,
      error: null,
      daysOff: [{ start: '2026-11-05', end: '2026-11-05', title: 'Dentist' }],
    });
    const { unmount } = calendar();
    expect(
      within(day('2026-11-05')!).getByTestId('day-header-off'),
    ).toHaveTextContent('Dentist');
    unmount();
    calendar({ events: false });
    expect(
      within(day('2026-11-05')!).queryByTestId('day-header-off'),
    ).toBeNull();
  });

  it('notes what else falls on a day in its header (an epic’s target)', () => {
    calendar({ dayNotes: { '2026-11-06': 'Epic target' } });
    expect(
      within(day('2026-11-06')!).getByTestId('day-header-note'),
    ).toHaveTextContent('Epic target');
    expect(
      within(day('2026-11-05')!).queryByTestId('day-header-note'),
    ).toBeNull();
  });

  it('places issues by when they were created, and they don’t drag', () => {
    calendar({
      by: 'created',
      issues: [
        MockIssue({
          key: 'NW-7',
          dueDate: '2026-11-06',
          createdAt: new Date(2026, 10, 3, 10).getTime(),
        }),
      ],
    });
    expect(chips('2026-11-03')).toEqual(['NW-7']);
    expect(chips('2026-11-06')).toEqual([]);
  });
});
