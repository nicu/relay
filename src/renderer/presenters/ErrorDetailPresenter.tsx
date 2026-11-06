import { Facts, GhostButton, Text } from '../primitives';
import styles from './ErrorDetailPresenter.module.css';

export interface ErrorDetailAction {
  label: string;
  icon?: 'refused' | 'trash' | 'plug' | 'copy' | 'external';
  shortcut?: string;
  onClick: () => void;
}

/**
 * One error in full, in the Errors page's panel: what was said, its facts
 * (source, change, HTTP status, attempts, what happened next), what it sent,
 * and what can be done about it.
 */
export function ErrorDetailPresenter({
  message,
  facts,
  payload,
  actions,
}: {
  message: string;
  facts: { label: string; value: string }[];
  /** What the change sent, redacted and shortened. */
  payload?: string;
  actions: ErrorDetailAction[];
}) {
  return (
    <div data-testid="error-detail" className={styles.detail}>
      <Text testId="error-detail-message" variant="body" as="p">
        {message}
      </Text>
      <Facts
        testId="error-detail-facts"
        small
        items={facts.map((fact) => ({
          label: fact.label,
          value: <Text variant="detail">{fact.value}</Text>,
        }))}
      />
      {payload && (
        <Text testId="error-detail-payload" variant="code" as="p">
          {payload}
        </Text>
      )}
      <div className={styles.actions}>
        {actions.map((action) => (
          <GhostButton
            key={action.label}
            icon={action.icon}
            label={action.label}
            shortcut={action.shortcut}
            onClick={action.onClick}
          />
        ))}
      </div>
    </div>
  );
}
