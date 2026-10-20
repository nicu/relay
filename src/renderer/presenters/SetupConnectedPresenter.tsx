import {
  Avatar,
  Button,
  Card,
  Divider,
  Facts,
  StatusPill,
  Text,
} from '../primitives';
import styles from './SetupConnectedPresenter.module.css';

interface SetupConnectedPresenterProps {
  account: { name: string; avatarUrl?: string };
  site: string;
  projects: string;
  assigned: string;
  onOpen: () => void;
}

/** Step 3: connected; who, where, and what was found. */
export function SetupConnectedPresenter({
  account,
  site,
  projects,
  assigned,
  onOpen,
}: SetupConnectedPresenterProps) {
  return (
    <div className={styles.step}>
      <StatusPill tone="ok" icon="check">
        Connected
      </StatusPill>
      <div className={styles.card}>
        <Card>
          <div className={styles.identity}>
            <Avatar name={account.name} src={account.avatarUrl} />
            <div className={styles.identityText}>
              <Text variant="subtitle">{account.name}</Text>
              <Text variant="meta">Atlassian account</Text>
            </div>
          </div>
          <Divider />
          <Facts
            wide
            items={[
              { label: 'Site', value: <Text variant="mono">{site}</Text> },
              {
                label: 'Projects',
                value: <Text variant="detail">{projects}</Text>,
              },
              {
                label: 'Assigned to you',
                value: <Text variant="detail">{assigned}</Text>,
              },
            ]}
          />
        </Card>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" size="md" onClick={onOpen}>
          Open Relay
        </Button>
      </div>
    </div>
  );
}
