import { useCallback } from 'react';
import { isDayOff, parseIsoDate } from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { commandEntry } from '../view-models/commandEntry';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useStore } from './useStore';

/**
 * A Timesheet day's menu (its header, a month's cell: right-click, the
 * Menu key, ⇧F10; docs/plans/timesheet-steps.md › Phase 2): Mark as day off,
 * or Not a day off for one of the user's own; a day the calendar feed took
 * out says so and changes nothing (the feed owns it). Then Days off in
 * Settings, where every one is listed. Each row is its command.
 */
export function useDayMenu() {
  const openMenu = useContextMenu();
  const own = useStore('app.preferences').daysOff;
  const feed = useStore('calendar.feed').daysOff;
  return useCallback(
    (date: string, at: { x: number; y: number }) => {
      const day = { start: date, end: date };
      const status: MenuEntry = isDayOff(date, own)
        ? commandEntry(
            'calendar.removeDaysOff',
            () => void runCommand('calendar.removeDaysOff', day),
          )
        : isDayOff(date, feed)
          ? {
              label: 'Off from your calendar',
              testId: 'menu-item-day-off-from-calendar',
              enabled: false,
              run: () => {},
            }
          : commandEntry(
              'calendar.addDaysOff',
              () => void runCommand('calendar.addDaysOff', day),
            );
      openMenu(
        [
          { header: formatDay(parseIsoDate(date)) },
          status,
          { separator: true },
          {
            label: 'Days off in Settings…',
            testId: 'menu-item-days-off-settings',
            run: () =>
              void runCommand('settings.open', {
                section: 'schedule',
                row: 'schedule.daysOff',
              }),
          },
        ],
        at,
      );
    },
    [openMenu, own, feed],
  );
}
