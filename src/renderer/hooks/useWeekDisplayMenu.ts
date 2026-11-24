import type { CalendarRange } from '../../shared/calendar';
import { commandEntry } from '../view-models/commandEntry';
import { formatClockTime } from '../../shared/format';
import { useCalendarPrefs } from './useCalendarPrefs';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useStore } from './useStore';

/** The Timesheet's View menu, for the range it shows. */
export function useWeekDisplayMenu(range: CalendarRange) {
  const display = useStore('timesheet.display');
  const { timeFormat, workStart } = useCalendarPrefs();
  const menu = useMenuButton();
  useCommandHandler('timesheet.toggleDisplayOptions', () => {
    // The month sizes its entries; the time grid (day and week) stacks them.
    if (range === 'month') {
      void menu.show([
        {
          label: 'Size entries by time',
          checked: display.proportional,
          run: () =>
            void runCommand('timesheet.setDisplay', {
              change: { proportional: !display.proportional },
            }),
        },
      ]);
      return;
    }
    const from = formatClockTime(workStart, timeFormat);
    void menu.show([
      commandEntry(
        'timesheet.setDisplay',
        () =>
          void runCommand('timesheet.setDisplay', {
            change: { stacked: !display.stacked },
          }),
        { label: `Stack worklogs from ${from}`, checked: display.stacked },
      ),
    ]);
  });
  return { ...menu, display };
}
