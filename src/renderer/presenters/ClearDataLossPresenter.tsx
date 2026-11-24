import { Text } from '../primitives';
import styles from './ClearDataLossPresenter.module.css';

/**
 * Under Clear data's confirm: what will be gone for good, by name, and how
 * many Jira copies come back on the next sync.
 */
export function ClearDataLossPresenter({
  permanent,
  others,
}: {
  /** What can't be undone, by label. */
  permanent: string[];
  /** How many Jira copies are cleared too (they download again). */
  others: number;
}) {
  return (
    <>
      <ul className={styles.list}>
        {permanent.map((label) => (
          <li key={label}>
            <Text
              testId={{ id: 'clear-data-confirm-item', 'data-label': label }}
              variant="body"
            >
              {label}
            </Text>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Text testId="clear-data-confirm-others" variant="detailMuted">
          {others === 1
            ? 'The Jira copy you ticked downloads again on the next sync.'
            : `The ${others} Jira copies you ticked download again on the next sync.`}
        </Text>
      )}
    </>
  );
}
