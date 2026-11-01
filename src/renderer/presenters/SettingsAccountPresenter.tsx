import type { Face } from '../../shared/data/models';
import {
  Avatar,
  Button,
  SettingsConnected,
  SettingsIdentity,
} from '../primitives';
import styles from './SettingsAccountPresenter.module.css';

/** The Jira account: who and where, with Reconnect and Disconnect. */
export function SettingsAccountPresenter({
  account,
  onConnect,
  onDisconnect,
}: {
  /** Absent while not connected. */
  account?: Face & { site: string };
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  if (!account) {
    return (
      <div className={styles.account}>
        <SettingsIdentity
          testId="settings-account"
          name="Not connected"
          detail="Connect to your Atlassian site to sync issues."
        />
        <Button
          testId="settings-account-connect"
          size="control"
          variant="raised"
          onClick={onConnect}
        >
          Connect…
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.account}>
      <Avatar
        testId="settings-account-avatar"
        name={account.name}
        src={account.avatarUrl}
      />
      <SettingsIdentity
        testId="settings-account"
        name={account.name}
        detail={account.site}
      />
      <SettingsConnected testId="settings-account-status">
        Connected
      </SettingsConnected>
      <span className={styles.actions}>
        <Button
          testId="settings-account-reconnect"
          size="control"
          variant="raised"
          onClick={onConnect}
        >
          Reconnect
        </Button>
        <Button
          testId="settings-account-disconnect"
          size="control"
          variant="raisedDanger"
          onClick={onDisconnect}
        >
          Disconnect
        </Button>
      </span>
    </div>
  );
}
