import {
  changeViewOrKind,
  normalizeViewStates,
  shareKindLayouts,
  toggleFold,
  type ViewStates,
} from '../../shared/view-state';
import type { AppContext } from '../core/context';

/**
 * How each view shows (store `views`, shared/view-state.ts): its layout
 * (shared by every page of a kind, `viewKind`), folded groups and filter,
 * per account in settings. Changed only by
 * `views.set` and `views.toggleFold`, merged here against what's kept, so
 * quick changes from any window, ⌘K, MCP or a plugin never overwrite each
 * other.
 */
export function registerViewState({
  commands,
  stores,
  settings,
}: Pick<AppContext, 'commands' | 'stores' | 'settings'>) {
  stores.define(
    'views',
    shareKindLayouts(normalizeViewStates(settings.get('views'))),
  );
  const save = (states: ViewStates) => {
    settings.set('views', states);
    stores.set('views', states);
  };
  commands.handle('views.set', ({ view, change }) => {
    if (typeof view !== 'string' || !view) return;
    save(changeViewOrKind(stores.get('views'), view, change ?? {}));
  });
  commands.handle('views.toggleFold', ({ view, group }) => {
    if (typeof view !== 'string' || !view || typeof group !== 'string') return;
    save(toggleFold(stores.get('views'), view, group));
  });
}
