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
 * keeps in its ⋯, and Configure toolbar…, which opens its own checklist.
 */
export function useToolbar(id: ToolbarId): ToolbarView {
  const hidden = useStore('app.preferences').toolbars[id];
  return {
    hidden,
    onCustomize: (items) =>
      void runCommand('toolbars.customize', { toolbar: id, items }),
  };
}

/**
 * Customize toolbar… (`toolbars.customize`): a live checklist of one
 * toolbar's controls, those drawn on the shown page, whose boxes run
 * `toolbars.setHidden`, as Show all does. A toolbar's Configure names its
 * own; ⌘K opens the page's own. Only on a page that has one.
 */
export function useToolbarCustomizer(page: PageView) {
  const openMenu = useContextMenu();
  const own = toolbarsOf(page)[0];
  const rows = useLiveRows((toolbar: ToolbarId, drawn?: string[]) => {
    const prefs = readStore('app.preferences');
    return toolbarCustomizerRows(
      toolbar,
      toolbarItems(toolbar, prefs.modules, { page: page.id, drawn }),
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
      const drawn = params?.items;
      void openMenu(rows(toolbar, drawn), undefined, {
        live: () => rows(toolbar, drawn),
      });
    },
    own !== undefined,
  );
}
