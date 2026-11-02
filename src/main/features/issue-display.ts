import {
  BUILT_IN_DISPLAY,
  displayFor,
  normalizeDisplay,
  type IssueDisplayState,
} from '../../shared/issue-display';
import type { AppContext } from '../core/context';

/** Issue views' display options: a default plus per-view overrides, kept in settings. */
export function registerIssueDisplay({
  commands,
  stores,
  settings,
}: Pick<AppContext, 'commands' | 'stores' | 'settings'>) {
  const stored = settings.get('issues.display');
  stores.define('issues.display', {
    defaults: normalizeDisplay(stored?.defaults ?? BUILT_IN_DISPLAY),
    views: Object.fromEntries(
      Object.entries(stored?.views ?? {}).map(([view, display]) => [
        view,
        normalizeDisplay(display),
      ]),
    ),
  });
  const save = (state: IssueDisplayState) => {
    settings.set('issues.display', state);
    stores.set('issues.display', state);
  };

  commands.handle('issues.setDisplay', ({ view, change, toggleStatus }) => {
    // Merged here, against the current state, so quick successive changes
    // from any window never overwrite each other.
    const state = stores.get('issues.display');
    const current = { ...displayFor(state, view), ...change };
    if (toggleStatus) {
      const name = toggleStatus.trim().toLowerCase();
      current.hiddenStatuses = current.hiddenStatuses.includes(name)
        ? current.hiddenStatuses.filter((hidden) => hidden !== name)
        : [...current.hiddenStatuses, name];
    }
    const display = normalizeDisplay(current);
    save({ ...state, views: { ...state.views, [view]: display } });
  });

  commands.handle('issues.resetDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: _removed, ...views } = state.views;
    save({ ...state, views });
  });

  commands.handle('issues.setDefaultDisplay', ({ view }) => {
    const state = stores.get('issues.display');
    const { [view]: current, ...views } = state.views;
    save({ defaults: current ?? displayFor(state, view), views });
  });
}
