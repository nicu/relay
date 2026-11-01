import { testAttrs, type TestId } from './testId';
import styles from './NewDivider.module.css';

/** `New · 4 ────` above the first unread event. */
export function NewDivider({
  testId,
  count,
  id,
}: {
  testId?: TestId;
  count: number;
  id?: string;
}) {
  return (
    <div
      {...testAttrs(testId, 'new-divider')}
      id={id}
      className={styles.divider}
      role="separator"
    >
      New · {count}
    </div>
  );
}
