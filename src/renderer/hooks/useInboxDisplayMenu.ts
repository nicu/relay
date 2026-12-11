import { commandEntry } from '../view-models/commandEntry';
import type { InboxGrouping } from '../../shared/data/inbox';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useInboxCommands } from './useInboxCommands';
import type { InboxList } from './useInboxList';
import { usePlatform } from './usePlatform';

const GROUPINGS: Record<InboxGrouping, string> = {
  type: 'Type',
  epic: 'Epic',
  issue: 'Issue',
  none: 'None',
};

/** The header's View menu, its `inbox.*` commands and the Snoozed toggle. */
export function useInboxDisplayMenu({
  grouping,
  showSnoozed,
  setShowSnoozed,
}: InboxList) {
  const { acceleratorFor } = usePlatform();
  const displayMenu = useMenuButton();
  const inboxActions = useInboxCommands({
    onToggleSnoozed: () => setShowSnoozed((value) => !value),
  });

  useCommandHandler('view.displayOptions', () => {
    void displayMenu.show([
      {
        label: 'Grouping',
        meta: GROUPINGS[grouping],
        submenu: () =>
          (Object.keys(GROUPINGS) as InboxGrouping[]).map((value) => ({
            label: GROUPINGS[value],
            checked: grouping === value,
            run: () =>
              void runCommand('inbox.setDisplay', {
                change: { grouping: value },
              }),
          })),
        run: () => {},
      },
      // What's shown | what changes every item (Mark all, Clear) | rules.
      commandEntry(
        'inbox.toggleSnoozed',
        () => void runCommand('inbox.toggleSnoozed', undefined),
        {
          checked: showSnoozed,
          accelerator: acceleratorFor('inbox.toggleSnoozed'),
        },
      ),
      { separator: true },
      ...inboxActions,
      { separator: true },
      commandEntry(
        'nav.open',
        () => void runCommand('nav.open', { page: 'rules' }),
        { label: 'Edit rules…' },
      ),
    ]);
  });

  return displayMenu;
}
