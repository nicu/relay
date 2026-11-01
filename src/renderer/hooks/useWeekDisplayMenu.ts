import type { CalendarRange } from '../../shared/calendar';
import { formatClockTime } from '../../shared/format';
import { useCalendarPrefs } from './useCalendarPrefs';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useStore } from './useStore';

/** The Timesheet's View menu, for the range it shows. */
export function useWeekDisplayMenu(range: CalendarRange) {
  const display = useStore('week.display');
  const { timeFormat, workStart } = useCalendarPrefs();
  const menu = useMenuButton();
  useCommandHandler('week.toggleDisplayOptions', () => {
    // The month sizes its entries; the time grid (day and week) stacks them.
    if (range === 'month') {
      void menu.show([
        {
          label: 'Size Entries by Time',
          checked: display.proportional,
          run: () =>
            void runCommand('week.setDisplay', {
              change: { proportional: !display.proportional },
            }),
        },
      ]);
      return;
    }
    const from = formatClockTime(workStart, timeFormat);
    void menu.show([
      {
        label: `Stack Worklogs from ${from}`,
        checked: display.stacked,
        run: () =>
          void runCommand('week.setDisplay', {
            change: { stacked: !display.stacked },
          }),
      },
    ]);
  });
  return { ...menu, display };
}
