import type { CalendarRange } from '../../shared/calendar';
import { isoDate } from '../../shared/calendar';
import { stepDate } from '../../shared/week-view';
import { runCommand, useCommandHandler } from './useCommands';
import { useWeekCursor } from './useWeekCursor';

const SHOW: Record<
  CalendarRange,
  'week.showDay' | 'week.showWeek' | 'week.showMonth'
> = {
  day: 'week.showDay',
  week: 'week.showWeek',
  month: 'week.showMonth',
};

/** The Timesheet's stepper and range: `week.*`, moving what the page shows. */
export function useWeekNavigation() {
  const [cursor, setCursor] = useWeekCursor();
  const { range, date } = cursor;
  const step = (direction: 1 | -1) =>
    setCursor({ date: stepDate(range, date, direction) });
  useCommandHandler('week.previous', () => step(-1));
  useCommandHandler('week.next', () => step(1));
  useCommandHandler('week.today', () =>
    setCursor({ date: isoDate(new Date()) }),
  );
  useCommandHandler('week.showDay', (params) =>
    setCursor({ range: 'day', date: params?.date ?? date }),
  );
  useCommandHandler('week.showWeek', () => setCursor({ range: 'week' }));
  useCommandHandler('week.showMonth', () => setCursor({ range: 'month' }));

  return {
    onRangeChange: (next: CalendarRange) =>
      void runCommand(SHOW[next], undefined),
    onPrevious: () => void runCommand('week.previous', undefined),
    onToday: () => void runCommand('week.today', undefined),
    onNext: () => void runCommand('week.next', undefined),
  };
}
