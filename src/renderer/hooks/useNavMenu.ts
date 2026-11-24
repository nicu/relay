import { useCallback } from 'react';
import { commandEntry } from '../view-models/commandEntry';
import { useCommandEntry } from './useCommandEntry';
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
  const entry = useCommandEntry();

  return useCallback(
    (id: string, label: string, at: At) => {
      let rest: MenuEntry[] = [];
      if (id === 'needs-me') {
        rest = [
          { separator: true },
          ...inboxEntries,
          { separator: true },
          entry('rules.resort'),
        ];
      } else if (id === 'my-work') {
        rest = [{ separator: true }, entry('sync.refreshAll')];
      }
      if (rest.length === 0) return Promise.resolve();
      return openMenu(
        [
          { header: label },
          commandEntry(
            'nav.open',
            () => void runCommand('nav.open', { page: id }),
            {
              label: 'Open',
              accelerator: acceleratorFor(
                id === 'needs-me' ? 'nav.inbox' : 'nav.myWork',
              ),
            },
          ),
          ...rest,
        ],
        at,
      );
    },
    [openMenu, acceleratorFor, inboxEntries, entry],
  );
}
