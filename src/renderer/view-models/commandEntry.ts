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
    run,
  };
}

/** A command's title, where a control names it (a button, a hover action). */
export const commandTitle = (id: CommandId) => COMMANDS[id].title;
