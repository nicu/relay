import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { shownViewMode } from '../view-models/issuesView';
import { runCommand, useCommandHandler } from './useCommands';
import { useStore } from './useStore';
import { viewIdOf } from './useListFilter';

/**
 * A view's layout, list, board, timeline or calendar, kept by main per page
 * (store `views`, `views.set`, so it changes headless too): the view
 * commands switch it (`issues.showList`, …) while it's shown, those it
 * offers only. What it shows of the one kept is `shownViewMode`'s.
 */
export function useIssueViewMode(
  storageKey: string,
  defaultMode: IssuesViewMode,
  offers: { timeline: boolean; calendar: boolean },
) {
  const view = viewIdOf(storageKey);
  const mode = useStore('views')[view]?.layout ?? defaultMode;
  const setMode = (layout: IssuesViewMode) =>
    void runCommand('views.set', { view, change: { layout } });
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
