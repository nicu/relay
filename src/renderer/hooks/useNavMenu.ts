import { useCallback } from 'react';
import type { CommandId } from '../../shared/commands';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useInboxWideEntries } from './useInboxCommands';
import { usePlatform } from './usePlatform';

type At = { x: number; y: number } | undefined;

/**
 * The sidebar's page rows' menu (right-click, or the menu key): open the
 * page, then what acts on all of it from anywhere. Inbox: Mark All, Clear,
 * Re-check Inbox; My work: refresh from Jira.
 */
export function useNavMenu() {
  const openMenu = useContextMenu();
  const { acceleratorFor } = usePlatform();
  const inboxEntries = useInboxWideEntries();

  return useCallback(
    (id: string, label: string, at: At) => {
      const entry = (command: CommandId, text: string): MenuEntry => ({
        label: text,
        accelerator: acceleratorFor(command),
        run: () => void runCommand(command, undefined as never),
      });
      const rest: MenuEntry[] =
        id === 'needs-me'
          ? [
              { separator: true },
              ...inboxEntries,
              { separator: true },
              entry('rules.resort', 'Re-check Inbox'),
            ]
          : id === 'my-work'
            ? [
                { separator: true },
                entry('issues.refresh', 'Refresh Everything from Jira'),
              ]
            : [];
      if (rest.length === 0) return Promise.resolve();
      return openMenu(
        [
          { header: label },
          {
            label: 'Open',
            accelerator: acceleratorFor(
              id === 'needs-me' ? 'nav.inbox' : 'nav.myWork',
            ),
            run: () => void runCommand('nav.open', { page: id }),
          },
          ...rest,
        ],
        at,
      );
    },
    [openMenu, acceleratorFor, inboxEntries],
  );
}
