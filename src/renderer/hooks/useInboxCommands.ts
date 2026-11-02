import type { PlainCommandId } from '../../shared/commands';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';

/** The Mark All and Clear submenus, for any menu that offers them. */
export function useInboxWideEntries(): MenuEntry[] {
  const { acceleratorFor } = usePlatform();
  const entry = (id: PlainCommandId, label: string): MenuEntry => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined),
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
