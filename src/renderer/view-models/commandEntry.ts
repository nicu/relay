// A menu row for a command, the one way a menu names one: its catalog
// title (docs/copy.md) and a test id from its id, so in-app menus, the menu
// bar and ⌘K say the same words, and a copy change breaks no test.

import { COMMANDS, type CommandId } from '../../shared/commands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { commandTestId } from '../primitives/testId';

export type MenuItemEntry = Extract<MenuEntry, { label: string }>;

/**
 * `id`'s row: `COMMANDS[id].title`, `menu-item-<id>`, and `run`. `extra`
 * adds its shortcut, whether it's enabled, or a toggle's label for its
 * state ("Mark as unread" for `inbox.toggleReadSelected`); the test id stays.
 */
export function commandEntry(
  id: CommandId,
  run: () => void,
  extra: Partial<MenuItemEntry> = {},
): MenuItemEntry {
  return {
    label: COMMANDS[id].title,
    ...extra,
    testId: commandTestId('menu-item', id),
    command: id,
    run,
  };
}

/**
 * A menu without the command rows `shown` refuses (a module that's off,
 * docs/modules.md), inside its submenus too, and without the separators and
 * headers that leaves with nothing to set apart.
 */
export function entriesOn(
  entries: readonly MenuEntry[],
  shown: (id: CommandId, params: unknown) => boolean,
): MenuEntry[] {
  let removed = false;
  const kept = entries.flatMap((entry): MenuEntry[] => {
    if (!('label' in entry)) return [entry];
    if (entry.command && !shown(entry.command, entry.commandParams)) {
      removed = true;
      return [];
    }
    const { submenu } = entry;
    if (!submenu) return [entry];
    return [
      {
        ...entry,
        // Read as it was: a submenu given at once stays at once.
        submenu: () => {
          const rows = submenu();
          return rows instanceof Promise
            ? rows.then((loaded) => entriesOn(loaded, shown))
            : entriesOn(rows, shown);
        },
      },
    ];
  });
  if (!removed) return kept;
  // A header with no row under it goes; then a separator first, last or
  // right before another.
  const headed = kept.filter(
    (entry, at) => !('header' in entry) || isRow(kept[at + 1]),
  );
  return headed.filter(
    (entry, at) =>
      !('separator' in entry) ||
      (at > 0 &&
        at < headed.length - 1 &&
        !('separator' in (headed[at + 1] as MenuEntry))),
  );
}

const isRow = (entry: MenuEntry | undefined) => !!entry && 'label' in entry;

/** A command's title, where a control names it (a button, a hover action). */
export const commandTitle = (id: CommandId) => COMMANDS[id].title;
