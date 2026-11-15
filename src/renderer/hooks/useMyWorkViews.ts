import type { MyWorkView } from '../../shared/pages';
import type { HeaderViews } from '../presenters/WeekHeaderPresenter';
import { runCommand } from './useCommands';

const OPTIONS: { value: MyWorkView; label: string }[] = [
  { value: 'my-work', label: 'My work' },
  { value: 'standup', label: 'Standup' },
];

/**
 * My work's header switch, `My work | Standup` (`myWork.setView`), the
 * same on both views' headers.
 */
export function useMyWorkViews(value: MyWorkView): HeaderViews {
  return {
    testId: 'my-work-views',
    options: OPTIONS,
    value,
    onChange: (view) =>
      void runCommand('myWork.setView', { view: view as MyWorkView }),
  };
}
