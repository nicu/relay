import { normalizeWeekDisplay } from '../../shared/calendar';
import type { AppContext } from '../core/context';

/**
 * The Timesheet's display options: the `timesheet.display` store and its
 * command, kept in setting `week.display` (its name from before the
 * Timesheet's commands were one namespace).
 */
export function registerWeek({ commands, stores, settings }: AppContext) {
  stores.define(
    'timesheet.display',
    normalizeWeekDisplay(settings.get('week.display')),
  );

  commands.handle('timesheet.setDisplay', ({ change }) => {
    // Merged against the current value so quick changes never overwrite each other.
    const display = normalizeWeekDisplay({
      ...stores.get('timesheet.display'),
      ...change,
    });
    settings.set('week.display', display);
    stores.set('timesheet.display', display);
  });
}
