import { Button, Spinner, Text } from '../primitives';
import styles from './SetupWaitingPresenter.module.css';

interface SetupWaitingPresenterProps {
  title: string;
  lead: string;
  /** Omit while nothing can be done but wait. */
  actions?: { onReopen: () => void; onCancel: () => void };
}

/** Step 2: waiting on the browser, then on Atlassian. */
export function SetupWaitingPresenter({
  title,
  lead,
  actions,
}: SetupWaitingPresenterProps) {
  return (
    <div className={styles.step}>
      <Spinner testId="setup-waiting-spinner" label={title} />
      <div className={styles.copy}>
        <Text testId="setup-waiting-title" variant="title" as="h1">
          {title}
        </Text>
        <Text testId="setup-waiting-lead" variant="lead" as="p">
          {lead}
        </Text>
      </div>
      {actions && (
        <div className={styles.actions}>
          <Button
            testId="setup-waiting-reopen"
            size="md"
            onClick={actions.onReopen}
          >
            Open browser again
          </Button>
          <Button
            testId="setup-waiting-cancel"
            variant="flat"
            size="md"
            onClick={actions.onCancel}
          >
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
