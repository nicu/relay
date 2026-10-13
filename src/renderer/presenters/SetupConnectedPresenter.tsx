import { Avatar, Button, Card, Divider, StatusPill, Text } from '../primitives';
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
          <dl className={styles.facts}>
            <dt>
              <Text variant="detailMuted">Site</Text>
            </dt>
            <dd>
              <Text variant="mono">{site}</Text>
            </dd>
            <dt>
              <Text variant="detailMuted">Projects</Text>
            </dt>
            <dd>
              <Text variant="detail">{projects}</Text>
            </dd>
            <dt>
              <Text variant="detailMuted">Assigned to you</Text>
            </dt>
            <dd>
              <Text variant="detail">{assigned}</Text>
            </dd>
          </dl>
        </Card>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" size="md" onClick={onOpen}>
          Open JiraAssistant
        </Button>
      </div>
    </div>
  );
}
