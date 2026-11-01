import { AppMark, Button, Text } from '../primitives';
import styles from './SetupConnectPresenter.module.css';

interface SetupConnectPresenterProps {
  /** Set when this build signs in through the browser: the main way. */
  onConnect?: () => void;
  onCreateToken: () => void;
  onEnterToken: () => void;
  /** Why the last sign-in didn't work. */
  error?: string;
}

/**
 * Step 1: sign in with the Atlassian account in the browser (the API token
 * is the other way); without browser sign-in, create or enter a token.
 */
export function SetupConnectPresenter({
  onConnect,
  onCreateToken,
  onEnterToken,
  error,
}: SetupConnectPresenterProps) {
  return (
    <div className={styles.step}>
      <AppMark size="lg" />
      <div className={styles.copy}>
        <Text testId="setup-connect-title" variant="title" as="h1">
          Connect to Jira
        </Text>
        <Text testId="setup-connect-lead" variant="lead" as="p">
          {onConnect
            ? "Sign in with your Atlassian account in the browser. You'll come straight back here when it's done."
            : 'Create an API token on your Atlassian account in the browser, then paste it here.'}
        </Text>
      </div>
      {error && (
        <Text testId="setup-connect-error" variant="error">
          {error}
        </Text>
      )}
      <div className={styles.actions}>
        {onConnect ? (
          <>
            <Button
              testId="setup-connect-connect"
              variant="primary"
              size="md"
              onClick={onConnect}
            >
              Connect
            </Button>
            <Button
              testId="setup-connect-enter-token"
              variant="flat"
              size="md"
              onClick={onEnterToken}
            >
              Use an API token
            </Button>
          </>
        ) : (
          <>
            <Button
              testId="setup-connect-create-token"
              variant="primary"
              size="md"
              onClick={onCreateToken}
            >
              Create an API token
            </Button>
            <Button
              testId="setup-connect-enter-token"
              variant="flat"
              size="md"
              onClick={onEnterToken}
            >
              I have a token
            </Button>
          </>
        )}
      </div>
      <div className={styles.footnote}>
        <Text testId="setup-connect-footnote" variant="meta" as="p">
          {onConnect
            ? 'You sign in on Atlassian’s site. Relay only gets the access you approve there.'
            : "The token acts as you, with your Jira access. Relay keeps it in your system's password store and can be disconnected anytime."}
        </Text>
      </div>
    </div>
  );
}
