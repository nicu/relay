import type { ActivityView } from '../../shared/activity';
import type { HeaderViews } from '../view-models/issuesView';
import { runCommand } from './useCommands';

const OPTIONS: { value: ActivityView; label: string }[] = [
  { value: 'activity', label: 'Activity' },
  { value: 'standup', label: 'Standup' },
];

/**
 * The Activity page's header switch, `Activity | Standup`
 * (`activity.setView`), the same on both views' headers: Standup is a view
 * of Activity, its one owner.
 */
export function useActivityViews(value: ActivityView): HeaderViews {
  return {
    testId: 'activity-views',
    options: OPTIONS,
    value,
    onChange: (view) =>
      void runCommand('activity.setView', { view: view as ActivityView }),
  };
}
