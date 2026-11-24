import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { shownViewMode } from '../view-models/issuesView';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';

/**
 * A view's layout, list, board, timeline or calendar (kept as
 * `<storageKey>.mode`): the view commands switch it (`issues.showList`, …)
 * while it's shown, those it offers only. What it shows of the one kept is
 * `shownViewMode`'s.
 */
export function useIssueViewMode(
  storageKey: string,
  defaultMode: IssuesViewMode,
  offers: { timeline: boolean; calendar: boolean },
) {
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    `${storageKey}.mode`,
    defaultMode,
  );
  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler(
    'issues.showCalendar',
    () => setMode('calendar'),
    offers.calendar,
  );
  useCommandHandler(
    'issues.showTimeline',
    () => setMode('timeline'),
    offers.timeline,
  );
  return shownViewMode(mode, offers);
}
