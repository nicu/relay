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
      <Spinner label={title} />
      <div className={styles.copy}>
        <Text variant="title" as="h1">
          {title}
        </Text>
        <Text variant="lead" as="p">
          {lead}
        </Text>
      </div>
      {actions && (
        <div className={styles.actions}>
          <Button size="md" onClick={actions.onReopen}>
            Open browser again
          </Button>
          <Button variant="flat" size="md" onClick={actions.onCancel}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}
