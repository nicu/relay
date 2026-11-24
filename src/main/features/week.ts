import { normalizeWeekDisplay } from '../../shared/calendar';
import type { AppContext } from '../core/context';

/** The Timesheet's display options: the `week.display` store and its command. */
export function registerWeek({ commands, stores, settings }: AppContext) {
  stores.define(
    'week.display',
    normalizeWeekDisplay(settings.get('week.display')),
  );

  commands.handle('timesheet.setDisplay', ({ change }) => {
    // Merged against the current value so quick changes never overwrite each other.
    const display = normalizeWeekDisplay({
      ...stores.get('week.display'),
      ...change,
    });
    settings.set('week.display', display);
    stores.set('week.display', display);
  });
}
