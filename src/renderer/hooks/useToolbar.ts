import type { PageView } from '../../shared/pages';
import { toolbarsOf, type ToolbarId } from '../../shared/toolbars';
import {
  toolbarCustomizerRows,
  type ToolbarView,
} from '../view-models/toolbarCustomizer';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useLiveRows } from './useContextMenu';
import { readStore, useStore } from './useStore';

/**
 * A header's Customize toolbar (docs/toolbars.md): the controls the user
 * keeps in its ⋯, and its right-click, which opens the checklist.
 */
export function useToolbar(id: ToolbarId): ToolbarView {
  const hidden = useStore('app.preferences').toolbars[id];
  return {
    hidden,
    onCustomize: () => void runCommand('toolbars.customize', undefined),
  };
}

/**
 * Customize toolbar… (`toolbars.customize`, ⌘K, a header's right-click): a
 * live checklist of the shown page's toolbars, whose boxes run
 * `toolbars.setHidden`, as Show all does. Only on a page that has one.
 */
export function useToolbarCustomizer(page: PageView) {
  const openMenu = useContextMenu();
  const toolbars = toolbarsOf(page);
  const rows = useLiveRows(() => {
    const prefs = readStore('app.preferences');
    return toolbarCustomizerRows(
      toolbars,
      prefs.toolbars,
      prefs.modules,
      (toolbar, items, hidden) =>
        void runCommand('toolbars.setHidden', { toolbar, items, hidden }),
    );
  });
  useCommandHandler(
    'toolbars.customize',
    () => void openMenu(rows(), undefined, { live: rows }),
    toolbars.length > 0,
  );
}
