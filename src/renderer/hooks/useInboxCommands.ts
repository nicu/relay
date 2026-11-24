import { useCommandEntry } from './useCommandEntry';
import { useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';

/** The Mark All and Clear submenus, for any menu that offers them. */
export function useInboxWideEntries(): MenuEntry[] {
  const entry = useCommandEntry();
  return [
    {
      label: 'Mark all',
      submenu: () => [
        entry('inbox.markAllRead', undefined, { label: 'Read' }),
        entry('inbox.markAllUnread', undefined, { label: 'Unread' }),
      ],
      run: () => {},
    },
    {
      label: 'Clear',
      submenu: () => [
        entry('inbox.clearRead', undefined, { label: 'All read' }),
        entry('inbox.clearAll', undefined, { label: 'All' }),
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
