import type { CalendarRange } from '../../shared/calendar';
import { isoDate } from '../../shared/calendar';
import { STEP_LABELS, stepDate } from '../../shared/week-view';
import { runCommand, useCommandHandler } from './useCommands';
import { useWeekCursor, type WeekCursor } from './useWeekCursor';

const SHOW: Record<
  CalendarRange,
  'week.showDay' | 'week.showWeek' | 'week.showMonth'
> = {
  day: 'week.showDay',
  week: 'week.showWeek',
  month: 'week.showMonth',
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
  useCommandHandler('week.previous', () => step(-1), enabled);
  useCommandHandler('week.next', () => step(1), enabled);
  useCommandHandler(
    'week.today',
    () => setCursor({ date: isoDate(new Date()) }),
    enabled,
  );
  useCommandHandler(
    'week.showDay',
    (params) => setCursor({ range: 'day', date: params?.date ?? date }),
    enabled,
  );
  useCommandHandler(
    'week.showWeek',
    () => setCursor({ range: 'week' }),
    enabled,
  );
  useCommandHandler(
    'week.showMonth',
    () => setCursor({ range: 'month' }),
    enabled,
  );

  return {
    previousLabel: STEP_LABELS[range][0],
    nextLabel: STEP_LABELS[range][1],
    onRangeChange: (next: CalendarRange) =>
      void runCommand(SHOW[next], undefined),
    onPrevious: () => void runCommand('week.previous', undefined),
    onToday: () => void runCommand('week.today', undefined),
    onNext: () => void runCommand('week.next', undefined),
  };
}

/** The Timesheet's stepper and range, moving its cursor. */
export function useWeekNavigation() {
  const [cursor, setCursor] = useWeekCursor();
  return useCalendarNavigation(cursor, setCursor);
}
