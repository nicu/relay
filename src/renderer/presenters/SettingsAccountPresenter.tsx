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
  account?: { name: string; avatarUrl?: string; site: string };
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  if (!account) {
    return (
      <div className={styles.account}>
        <SettingsIdentity
          name="Not connected"
          detail="Connect to your Atlassian site to sync issues."
        />
        <Button size="control" variant="raised" onClick={onConnect}>
          Connect…
        </Button>
      </div>
    );
  }
  return (
    <div className={styles.account}>
      <Avatar name={account.name} src={account.avatarUrl} />
      <SettingsIdentity name={account.name} detail={account.site} />
      <SettingsConnected>Connected</SettingsConnected>
      <span className={styles.actions}>
        <Button size="control" variant="raised" onClick={onConnect}>
          Reconnect
        </Button>
        <Button size="control" variant="raisedDanger" onClick={onDisconnect}>
          Disconnect
        </Button>
      </span>
    </div>
  );
}
