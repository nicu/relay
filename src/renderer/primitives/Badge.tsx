import { testAttrs, type TestId } from './testId';
import styles from './Badge.module.css';

interface BadgeProps {
  testId?: TestId;
  count: number;
  /** Smaller pill pinned to the corner of a rail icon. */
  compact?: boolean;
}

/** Accent count ("your turn", unread). */
export function Badge({ testId, count, compact }: BadgeProps) {
  return (
    <span
      {...testAttrs(testId)}
      className={compact ? `${styles.badge} ${styles.compact}` : styles.badge}
    >
      <span className={styles.digits}>{count}</span>
    </span>
  );
}
