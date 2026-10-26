import type { CommandId } from '../../shared/commands';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';

/**
 * The inbox-wide commands (⇧⌥U, ⇧⌫, Mark All and Clear in the Display menu
 * and the sidebar's Inbox menu), handled by the window frame, so they run
 * from any page.
 */
export function useInboxWideCommands() {
  const markAll = useMutation('inboxMarkAll');
  const clearAll = useMutation('inboxClearAll');

  useCommandHandler('inbox.markAllRead', () => {
    void markAll.run({ read: true });
  });
  useCommandHandler('inbox.markAllUnread', () => {
    void markAll.run({ read: false });
  });
  useCommandHandler('inbox.clearRead', () => {
    void clearAll.run({ onlyRead: true });
  });
  useCommandHandler('inbox.clearAll', () => {
    void clearAll.run({});
  });
}

/** The Mark All and Clear submenus, for any menu that offers them. */
export function useInboxWideEntries(): MenuEntry[] {
  const { acceleratorFor } = usePlatform();
  const entry = (id: CommandId, label: string): MenuEntry => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined as never),
  });
  return [
    {
      label: 'Mark All',
      submenu: () => [
        entry('inbox.markAllRead', 'Read'),
        entry('inbox.markAllUnread', 'Unread'),
      ],
      run: () => {},
    },
    {
      label: 'Clear',
      submenu: () => [
        entry('inbox.clearRead', 'All Read'),
        entry('inbox.clearAll', 'All'),
      ],
      run: () => {},
    },
  ];
}

/**
 * The inbox page's own commands: `onToggleSnoozed` shows or hides the
 * Snoozed section, which the page owns. Returns the inbox-wide submenus for
 * the Display menu.
 */
export function useInboxCommands({
  onToggleSnoozed,
}: {
  onToggleSnoozed: () => void;
}) {
  useCommandHandler('inbox.toggleSnoozed', onToggleSnoozed);
  return useInboxWideEntries();
}
