import { Facts, Text } from '../primitives';
import styles from './ErrorDetailPresenter.module.css';

/**
 * One error in full, in the Errors page's panel: what was said, its facts
 * (source, change, HTTP status, attempts, what happened next) and what it
 * sent. What can be done about it is the panel's toolbar.
 */
export function ErrorDetailPresenter({
  message,
  facts,
  payload,
}: {
  message: string;
  facts: { label: string; value: string }[];
  /** What the change sent, redacted and shortened. */
  payload?: string;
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
    </div>
  );
}
