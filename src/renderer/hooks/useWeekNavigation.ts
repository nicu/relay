import type { CalendarRange } from '../../shared/calendar';
import { isoDate } from '../../shared/calendar';
import { STEP_LABELS, stepDate } from '../../shared/week-view';
import { runCommand, useCommandHandler } from './useCommands';
import { useWeekCursor, type WeekCursor } from './useWeekCursor';

const SHOW: Record<
  CalendarRange,
  'timesheet.showDay' | 'timesheet.showWeek' | 'timesheet.showMonth'
> = {
  day: 'timesheet.showDay',
  week: 'timesheet.showWeek',
  month: 'timesheet.showMonth',
};

/**
 * A calendar's stepper and range (the Timesheet's, an issue calendar's):
 * `week.*`, moving what `cursor` shows while `enabled`, and the stepper's
 * buttons running them.
 */
export function useCalendarNavigation(
  cursor: WeekCursor,
  setCursor: (next: Partial<WeekCursor>) => void,
  enabled = true,
) {
  const { range, date } = cursor;
  const step = (direction: 1 | -1) =>
    setCursor({ date: stepDate(range, date, direction) });
  useCommandHandler('timesheet.previous', () => step(-1), enabled);
  useCommandHandler('timesheet.next', () => step(1), enabled);
  useCommandHandler(
    'timesheet.today',
    () => setCursor({ date: isoDate(new Date()) }),
    enabled,
  );
  useCommandHandler(
    'timesheet.showDay',
    (params) => setCursor({ range: 'day', date: params?.date ?? date }),
    enabled,
  );
  useCommandHandler(
    'timesheet.showWeek',
    () => setCursor({ range: 'week' }),
    enabled,
  );
  useCommandHandler(
    'timesheet.showMonth',
    () => setCursor({ range: 'month' }),
    enabled,
  );

  return {
    previousLabel: STEP_LABELS[range][0],
    nextLabel: STEP_LABELS[range][1],
    onRangeChange: (next: CalendarRange) =>
      void runCommand(SHOW[next], undefined),
    onPrevious: () => void runCommand('timesheet.previous', undefined),
    onToday: () => void runCommand('timesheet.today', undefined),
    onNext: () => void runCommand('timesheet.next', undefined),
  };
}

/** The Timesheet's stepper and range, moving its cursor. */
export function useWeekNavigation() {
  const [cursor, setCursor] = useWeekCursor();
  return useCalendarNavigation(cursor, setCursor);
}
