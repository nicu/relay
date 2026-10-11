import {
  Avatar,
  SettingsButton,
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
        <SettingsButton onClick={onConnect}>Connect…</SettingsButton>
      </div>
    );
  }
  return (
    <div className={styles.account}>
      <Avatar name={account.name} src={account.avatarUrl} />
      <SettingsIdentity name={account.name} detail={account.site} />
      <SettingsConnected>Connected</SettingsConnected>
      <span className={styles.actions}>
        <SettingsButton onClick={onConnect}>Reconnect</SettingsButton>
        <SettingsButton variant="danger" onClick={onDisconnect}>
          Disconnect
        </SettingsButton>
      </span>
    </div>
  );
}
