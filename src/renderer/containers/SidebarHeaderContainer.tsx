import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { SidebarHeaderPresenter } from '../presenters/SidebarHeaderPresenter';
import {
  accountMenu,
  accountSwitcherView,
} from '../view-models/accountSwitcher';

/** Switch to Account 1…9 (no keys by default): the switcher's signed-in accounts, in order. */
const SWITCH_COMMANDS = [
  'accounts.switch1',
  'accounts.switch2',
  'accounts.switch3',
  'accounts.switch4',
  'accounts.switch5',
  'accounts.switch6',
  'accounts.switch7',
  'accounts.switch8',
  'accounts.switch9',
] as const;

/**
 * The sidebar's header (docs/ui-structure.md › Sidebar): the account
 * switcher, Search and New issue.
 */
export function SidebarHeaderContainer({ compact }: { compact: boolean }) {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const account = accountSwitcherView(useStore('jira.connection'));
  // Every account the app knows (docs/plans/multi-account.md).
  const accounts = useStore('accounts');
  const menu = useMenuButton();
  return (
    <SidebarHeaderPresenter
      account={account}
      compact={compact}
      menuOpen={menu.open}
      menuButtonRef={menu.buttonRef}
      onOpenMenu={() =>
        void menu.show(
          accountMenu(
            account,
            {
              connect: () => void runCommand('app.openSetupWindow', undefined),
              openSettings: () => void runCommand('settings.open', undefined),
              openAccountSettings: () =>
                void runCommand('settings.open', {
                  section: 'jira',
                  row: 'jira.account',
                }),
              signOut: () => void runCommand('jira.disconnect', undefined),
              switchTo: (key) =>
                void runCommand('accounts.switchTo', { account: key }),
              add: () => void runCommand('accounts.add', undefined),
            },
            {
              settings: acceleratorFor('settings.open'),
              nth: SWITCH_COMMANDS.map((id) => acceleratorFor(id)),
            },
            accounts,
          ),
          { label: 'Account' },
        )
      }
      shortcuts={{
        search: shortcutFor('search.open'),
        newIssue: shortcutFor('issues.create'),
      }}
      // The Search page, with its recent searches (⌘K is the palette).
      onSearch={() => void runCommand('search.open', undefined)}
      onNewIssue={() => void runCommand('issues.create', undefined)}
    />
  );
}
