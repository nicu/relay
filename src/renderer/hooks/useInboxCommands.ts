import { useRef, useState } from 'react';
import { KEYMAP, toAccelerator } from '../../shared/keymap';
import { COMMANDS, type CommandId } from '../../shared/commands';
import { useMutation } from '../data/useMutation';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';

/**
 * The inbox-wide commands (the header's ⋯ menu, ⌥U, ⇧⌫), handled while the
 * inbox is mounted. Returns the ⋯ button's props for `InboxHeaderPresenter`.
 * `onToggleSnoozed` shows or hides the Snoozed section, which the page owns.
 */
export function useInboxCommands({
  onToggleSnoozed,
}: {
  onToggleSnoozed: () => void;
}) {
  const markAll = useMutation('inboxMarkAll');
  const clearAll = useMutation('inboxClearAll');
  const openMenu = useContextMenu();
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);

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

  useCommandHandler('inbox.openMoreMenu', () => {
    const entry = (id: CommandId): MenuEntry => {
      const binding = KEYMAP[id];
      return {
        label: COMMANDS[id].title,
        accelerator: binding ? toAccelerator(binding) : undefined,
        run: () => void runCommand(id, undefined as never),
      };
    };
    // Under the button, like the Display popover.
    const rect = moreButtonRef.current?.getBoundingClientRect();
    setMoreOpen(true);
    void openMenu(
      [
        entry('inbox.markAllRead'),
        entry('inbox.markAllUnread'),
        { separator: true },
        entry('inbox.clearRead'),
        entry('inbox.clearAll'),
        { separator: true },
        entry('inbox.toggleSnoozed'),
      ],
      rect ? { x: rect.left, y: rect.bottom + 4 } : undefined,
    ).finally(() => setMoreOpen(false));
  });

  return {
    moreOpen,
    moreButtonRef,
    onOpenMore: () => void runCommand('inbox.openMoreMenu', undefined),
  };
}
