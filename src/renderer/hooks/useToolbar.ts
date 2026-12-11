import type { PageView } from '../../shared/pages';
import {
  toolbarItems,
  toolbarsOf,
  type ToolbarId,
} from '../../shared/toolbars';
import {
  toolbarCustomizerRows,
  type ToolbarView,
} from '../view-models/toolbarCustomizer';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useLiveRows } from './useContextMenu';
import { readStore, useStore } from './useStore';

/**
 * A header's Customize toolbar (docs/toolbars.md): the controls the user
 * keeps in its ⋯, and its right-click, which opens its own checklist.
 */
export function useToolbar(id: ToolbarId): ToolbarView {
  const hidden = useStore('app.preferences').toolbars[id];
  return {
    hidden,
    onCustomize: () => void runCommand('toolbars.customize', { toolbar: id }),
  };
}

/**
 * Customize toolbar… (`toolbars.customize`): a live checklist of one
 * toolbar's controls, those drawn on the shown page, whose boxes run
 * `toolbars.setHidden`, as Show all does. A header's right-click names its
 * toolbar; ⌘K opens the page's own. Only on a page that has one.
 */
export function useToolbarCustomizer(page: PageView) {
  const openMenu = useContextMenu();
  const own = toolbarsOf(page)[0];
  const rows = useLiveRows((toolbar: ToolbarId) => {
    const prefs = readStore('app.preferences');
    return toolbarCustomizerRows(
      toolbar,
      toolbarItems(toolbar, prefs.modules, page.id),
      prefs.toolbars[toolbar],
      (items, hidden) =>
        void runCommand('toolbars.setHidden', { toolbar, items, hidden }),
    );
  });
  useCommandHandler(
    'toolbars.customize',
    (params) => {
      const toolbar = params?.toolbar ?? own;
      if (!toolbar) return;
      void openMenu(rows(toolbar), undefined, {
        live: () => rows(toolbar),
      });
    },
    own !== undefined,
  );
}
