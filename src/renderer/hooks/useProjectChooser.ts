import {
  projectChooserRows,
  type ProjectChoice,
} from '../view-models/projectChooser';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useLiveRows } from './useContextMenu';
import { readStore } from './useStore';

/**
 * Choose projects… (`projects.choose`, the Projects heading's menu, ⌘K):
 * a live checklist of every project, shown and hidden, whose boxes run
 * `projects.setHidden`, as Show all and Hide all do.
 */
export function useProjectChooser(projects: readonly ProjectChoice[]) {
  const openMenu = useContextMenu();
  const rows = useLiveRows(() =>
    projectChooserRows(
      projects,
      readStore('projects.arrangement'),
      (keys, hidden) => void runCommand('projects.setHidden', { keys, hidden }),
    ),
  );
  const open = (at?: { x: number; y: number }) =>
    void openMenu(rows(), at, { live: rows, search: 'Find a project…' });

  useCommandHandler('projects.choose', () => open(), projects.length > 0);
  return open;
}
