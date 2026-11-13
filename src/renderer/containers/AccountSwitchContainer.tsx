import { waitingText } from '../../shared/account-switch';
import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

/**
 * A switch of account with changes not in Jira yet (store
 * `accounts.switching`, shared/account-switch.ts): Switch Now keeps them
 * for the next time this account is shown (they're saved already); Wait
 * Until Sent sends them first, then switches; Cancel stays.
 */
export function AccountSwitchContainer() {
  const switching = useStore('accounts.switching');
  if (!switching) return null;
  const { to, toName, fromName, waiting, sending, stuck } = switching;
  const now = () =>
    void runCommand('accounts.switchTo', { account: to, waiting: 'queue' });
  const cancel = () => void runCommand('accounts.cancelSwitch', undefined);

  if (sending) {
    return (
      <ConfirmPresenter
        title={`Sending to ${fromName}…`}
        detail={`${waiting} left to reach Jira. ${toName} opens once they have.`}
        confirmLabel="Switch Now"
        onConfirm={now}
        onCancel={cancel}
      />
    );
  }
  return (
    <ConfirmPresenter
      title={`Switch to ${toName}?`}
      detail={`${waitingText(waiting)} reached Jira yet. ${
        stuck ? `${stuck} ` : ''
      }They’re saved, and go out the next time you open ${fromName}.`}
      confirmLabel="Switch Now"
      onConfirm={now}
      alternative={{
        label: 'Wait Until Sent',
        onClick: () =>
          void runCommand('accounts.switchTo', {
            account: to,
            waiting: 'send',
          }),
      }}
      onCancel={cancel}
    />
  );
}
