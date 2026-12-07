import type { IssuesViewMode } from '../view-models/epicPage';
import { shownViewMode } from '../view-models/issuesView';
import { runCommand, useCommandHandler } from './useCommands';
import { layoutOf } from '../../shared/view-state';
import { useStore } from './useStore';
import { viewIdOf } from './useListFilter';

/**
 * A view's layout, list, board, timeline or calendar, kept by main per page,
 * or per kind of page (every epic: `viewKind`) (store `views`, `views.set`,
 * so it changes headless too): the view
 * commands switch it (`issues.showList`, …) while it's shown, those it
 * offers only. What it shows of the one kept is `shownViewMode`'s.
 */
export function useIssueViewMode(
  storageKey: string,
  defaultMode: IssuesViewMode,
  offers: { timeline: boolean; calendar: boolean },
) {
  const view = viewIdOf(storageKey);
  const mode = layoutOf(useStore('views'), view) ?? defaultMode;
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
