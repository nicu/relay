import styles from './NewDivider.module.css';

/** `New · 4 ────` above the first unread event. */
export function NewDivider({ count }: { count: number }) {
  return (
    <div className={styles.divider} role="separator">
      New · {count}
    </div>
  );
}
