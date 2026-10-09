import styles from './Badge.module.css';

interface BadgeProps {
  count: number;
  /** Smaller pill pinned to the corner of a rail icon. */
  compact?: boolean;
}

/** Accent count ("your turn", unread). */
export function Badge({ count, compact }: BadgeProps) {
  return (
    <span
      className={compact ? `${styles.badge} ${styles.compact}` : styles.badge}
    >
      {count}
    </span>
  );
}
