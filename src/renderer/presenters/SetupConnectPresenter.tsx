import { AppMark, Button, Text } from '../primitives';
import styles from './SetupConnectPresenter.module.css';

interface SetupConnectPresenterProps {
  iconSrc: string;
  onCreateToken: () => void;
  onEnterToken: () => void;
}

/** Step 1: explain the API token and send the user to create one. */
export function SetupConnectPresenter({
  iconSrc,
  onCreateToken,
  onEnterToken,
}: SetupConnectPresenterProps) {
  return (
    <div className={styles.step}>
      <AppMark src={iconSrc} size="lg" />
      <div className={styles.copy}>
        <Text variant="title" as="h1">
          Connect to Jira
        </Text>
        <Text variant="lead" as="p">
          Create an API token on your Atlassian account in the browser, then
          paste it here.
        </Text>
      </div>
      <div className={styles.actions}>
        <Button variant="primary" size="md" onClick={onCreateToken}>
          Create an API token
        </Button>
        <Button variant="flat" size="md" onClick={onEnterToken}>
          I have a token
        </Button>
      </div>
      <div className={styles.footnote}>
        <Text variant="meta" as="p">
          The token acts as you, with your Jira access. JiraAssistant keeps it
          in your system's password store and can be disconnected anytime.
        </Text>
      </div>
    </div>
  );
}
