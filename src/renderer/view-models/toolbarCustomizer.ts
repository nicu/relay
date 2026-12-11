// Customize toolbar… (`toolbars.customize`, docs/toolbars.md): the shown
// page's toolbars, a box per control, ticked while it shows in the header
// and unticked while it waits in the header's ⋯. A checklist menu, as
// Choose projects… is: a box changes it and the menu stays open.

import type { ModulesOn } from '../../shared/modules';
import {
  TOOLBARS,
  toolbarItems,
  type ToolbarId,
  type ToolbarsHidden,
} from '../../shared/toolbars';
import type { MenuEntry } from '../hooks/useContextMenu';

/** What a header needs to honour Customize toolbar. */
export interface ToolbarView {
  /** Its controls kept in the ⋯ (`HeaderItem` ids). */
  hidden: readonly string[];
  /** A right-click on it: the checklist. */
  onCustomize: () => void;
}

/**
 * The checklist's rows: Show all, then each toolbar's controls under its
 * name when the page has more than one.
 */
export function toolbarCustomizerRows(
  toolbars: readonly ToolbarId[],
  hidden: ToolbarsHidden,
  modules: ModulesOn | undefined,
  setHidden: (toolbar: ToolbarId, items: string[], hidden: boolean) => void,
): MenuEntry[] {
  const listed = toolbars.map((id) => ({
    id,
    items: toolbarItems(id, modules),
  }));
  const anyHidden = listed.some(({ id, items }) =>
    items.some((item) => hidden[id].includes(item.id)),
  );
  return [
    {
      label: 'Show all',
      testId: 'menu-item-toolbar-show-all',
      enabled: anyHidden,
      run: () => {
        for (const { id, items } of listed) {
          const ids = items
            .map((item) => item.id)
            .filter((item) => hidden[id].includes(item));
          if (ids.length > 0) setHidden(id, ids, false);
        }
      },
    },
    ...listed.flatMap(({ id, items }): MenuEntry[] => [
      { separator: true },
      ...(listed.length > 1 ? [{ header: TOOLBARS[id].title }] : []),
      ...items.map((item): MenuEntry => {
        const shown = !hidden[id].includes(item.id);
        const flip = () => setHidden(id, [item.id], shown);
        return {
          label: item.label,
          testId: `menu-item-toolbar-${id}-${item.id}`,
          checked: shown,
          toggle: flip,
          run: flip,
        };
      }),
    ]),
  ];
}
