// Days off from where they're seen (docs/plans/timesheet-steps.md › Phase 2):
// `calendar.addDaysOff` and `calendar.removeDaysOff` change the `daysOff`
// preference Settings › General › Region lists. From a window each is an
// undo step; MCP, plugins and automation change it as Settings does. The
// calendar feed's days are its own, never changed here.

import {
  isoDate,
  parseIsoDate,
  withDaysOff,
  withoutDaysOff,
  type DayOff,
} from '../../shared/calendar';
import { isEqual } from '../../shared/equal';
import { formatDay } from '../../shared/format';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import type { SettingsFeature } from './settings';

/** `Mon 7 Dec`, or `Mon 7 Dec – Wed 9 Dec`. */
const rangeWords = (start: string, end: string) =>
  start === end
    ? formatDay(parseIsoDate(start))
    : `${formatDay(parseIsoDate(start))} – ${formatDay(parseIsoDate(end))}`;

export function registerDaysOff(
  context: AppContext,
  {
    record,
    settings,
  }: { record: RecordUndo; settings: Pick<SettingsFeature, 'setPreference'> },
) {
  const { commands, stores } = context;
  const current = () => stores.get('app.preferences').daysOff;

  const change = (
    window: unknown,
    next: DayOff[],
    words: { label: string; done: string },
  ) => {
    if (isEqual(current(), next)) return;
    if (!window) {
      settings.setPreference('daysOff', next);
      return;
    }
    record({
      ...words,
      capture: () => {
        const was = current();
        return () => settings.setPreference('daysOff', was);
      },
      apply: () => settings.setPreference('daysOff', next),
    });
  };

  const range = (params?: { start?: string; end?: string }) => {
    const start = params?.start ?? isoDate(new Date());
    const end = params?.end ?? start;
    return start <= end ? { start, end } : { start: end, end: start };
  };

  commands.handle('calendar.addDaysOff', (params, origin) => {
    const { start, end } = range(params);
    const what = rangeWords(start, end);
    const many = start !== end;
    change(origin.window, withDaysOff(current(), start, end), {
      label: `Mark ${what} as ${many ? 'days' : 'a day'} off`,
      done: `Marked ${what} as ${many ? 'days' : 'a day'} off`,
    });
  });

  commands.handle('calendar.removeDaysOff', (params, origin) => {
    const { start, end } = range(params);
    const what = rangeWords(start, end);
    const days = start !== end ? 'working days' : 'a working day';
    change(origin.window, withoutDaysOff(current(), start, end), {
      label: `Make ${what} ${days}`,
      done: `Made ${what} ${days}`,
    });
  });
}
