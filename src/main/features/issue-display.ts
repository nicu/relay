import {
  displayFor,
  normalizeDisplay,
  normalizeDisplayState,
  type IssueDisplayState,
} from '../../shared/issue-display';
import { viewKind } from '../../shared/view-state';
import type { AppContext } from '../core/context';

/**
 * Issue views' display options, kept in settings: each view's last, every
 * epic, project or release sharing its kind's (`viewKind`).
 */
export function registerIssueDisplay({
  commands,
  stores,
  settings,
}: Pick<AppContext, 'commands' | 'stores' | 'settings'>) {
  stores.define(
    'issues.display',
    normalizeDisplayState(settings.get('issues.display')),
  );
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
    save({ views: { ...state.views, [viewKind(view)]: display } });
  });
}
