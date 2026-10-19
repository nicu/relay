import type { CommandId } from '../../shared/commands';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { usePlatform } from './usePlatform';

/**
 * The inbox-wide commands (⇧U, ⇧⌫, the Display menu's Mark All and Clear),
 * handled while the inbox is mounted. Returns those two submenus for the
 * Display menu. `onToggleSnoozed` shows or hides the Snoozed section, which
 * the page owns.
 */
export function useInboxCommands({
  onToggleSnoozed,
}: {
  onToggleSnoozed: () => void;
}) {
  const markAll = useMutation('inboxMarkAll');
  const clearAll = useMutation('inboxClearAll');
  const { acceleratorFor } = usePlatform();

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
  useCommandHandler('inbox.toggleSnoozed', onToggleSnoozed);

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
  ] satisfies MenuEntry[];
}
