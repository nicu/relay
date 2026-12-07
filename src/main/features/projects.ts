import {
  arrangementAfter,
  NO_ARRANGEMENT,
  type ProjectArrangeChange,
} from '../../shared/projects';
import type { AppContext } from '../core/context';

/**
 * Projects pinned and hidden in the sidebar (store `projects.arrangement`,
 * kept in settings): one choice for the whole app. Hidden ones also leave
 * Triage, and their lists stop being read (sync/topics/lists.ts).
 */
export function registerProjects({
  commands,
  stores,
  settings,
}: Pick<AppContext, 'commands' | 'stores' | 'settings'>) {
  stores.define(
    'projects.arrangement',
    settings.get('projects.arrangement') ?? NO_ARRANGEMENT,
  );
  const change = (key: string, how: ProjectArrangeChange) => {
    const next = arrangementAfter(stores.get('projects.arrangement'), key, how);
    settings.set('projects.arrangement', next);
    stores.set('projects.arrangement', next);
  };
  commands.handle('projects.pin', ({ key }) => change(key, 'pin'));
  commands.handle('projects.unpin', ({ key }) => change(key, 'unpin'));
  commands.handle('projects.hide', ({ key }) => change(key, 'hide'));
  commands.handle('projects.show', ({ key }) => change(key, 'show'));
}
