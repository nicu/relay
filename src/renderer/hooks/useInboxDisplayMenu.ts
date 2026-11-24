import { COMMANDS } from '../../shared/commands';
import type { InboxGrouping } from '../../shared/data/inbox';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useInboxCommands } from './useInboxCommands';
import type { InboxList } from './useInboxList';
import { usePlatform } from './usePlatform';

const GROUPINGS: Record<InboxGrouping, string> = {
  type: 'Type',
  epic: 'Epic',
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

  useCommandHandler('inbox.toggleDisplayOptions', () => {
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
      { separator: true },
      {
        label: COMMANDS['inbox.toggleSnoozed'].title,
        checked: showSnoozed,
        accelerator: acceleratorFor('inbox.toggleSnoozed'),
        run: () => void runCommand('inbox.toggleSnoozed', undefined),
      },
      ...inboxActions,
      { separator: true },
      {
        label: 'Edit rules…',
        run: () => void runCommand('nav.open', { page: 'rules' }),
      },
    ]);
  });

  return displayMenu;
}
