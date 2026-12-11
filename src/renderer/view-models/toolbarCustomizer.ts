// Customize toolbar… (`toolbars.customize`, docs/toolbars.md): one
// toolbar's controls, a box each, ticked while it shows in the header and
// unticked while it waits in the header's ⋯. A checklist menu, as Choose
// projects… is: a box changes it and the menu stays open.

import type { ToolbarItem, ToolbarId } from '../../shared/toolbars';
import type { MenuEntry } from '../hooks/useContextMenu';

/** What a header needs to honour Customize toolbar. */
export interface ToolbarView {
  /** Its controls kept in the ⋯ (`HeaderItem` ids). */
  hidden: readonly string[];
  /**
   * Configure toolbar… (the ⋯'s last row, or its own button): the checklist
   * of the controls its bar draws (`items`, `HeaderItem` ids).
   */
  onCustomize: (items: string[]) => void;
}

/** The checklist's rows: Show all, then a box per control (`toolbarItems`). */
export function toolbarCustomizerRows(
  toolbar: ToolbarId,
  items: readonly ToolbarItem[],
  hidden: readonly string[],
  setHidden: (items: string[], hidden: boolean) => void,
): MenuEntry[] {
  const hiddenIds = items
    .map((item) => item.id)
    .filter((id) => hidden.includes(id));
  return [
    {
      label: 'Show all',
      testId: 'menu-item-toolbar-show-all',
      enabled: hiddenIds.length > 0,
      run: () => setHidden(hiddenIds, false),
    },
    { separator: true },
    ...items.map((item): MenuEntry => {
      const shown = !hidden.includes(item.id);
      const flip = () => setHidden([item.id], shown);
      return {
        label: item.label,
        testId: `menu-item-toolbar-${toolbar}-${item.id}`,
        checked: shown,
        toggle: flip,
        run: flip,
      };
    }),
  ];
}
