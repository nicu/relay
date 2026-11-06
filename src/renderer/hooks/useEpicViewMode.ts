import { CALENDAR_LAYOUT_SHOWN } from '../../shared/issue-calendar';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';

/** An epic's list, board, timeline or calendar: the view commands switch it, as My work's. */
export function useEpicViewMode() {
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    'relay.epic.mode',
    'list',
  );
  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler('issues.showTimeline', () => setMode('timeline'));
  useCommandHandler(
    'issues.showCalendar',
    () => setMode('calendar'),
    CALENDAR_LAYOUT_SHOWN,
  );
  // A Calendar kept from before it was hidden shows the list.
  return mode === 'calendar' && !CALENDAR_LAYOUT_SHOWN ? 'list' : mode;
}
