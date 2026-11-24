import { Text } from '../primitives';
import { FactFieldsPresenter } from './FactFieldsPresenter';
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
      <FactFieldsPresenter testId="error-detail-facts" facts={facts} />
      {payload && (
        <Text testId="error-detail-payload" variant="code" as="p">
          {payload}
        </Text>
      )}
    </div>
  );
}
