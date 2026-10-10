import styles from './NewDivider.module.css';

/** `New · 4 ────` above the first unread event. */
export function NewDivider({ count, id }: { count: number; id?: string }) {
  return (
    <div id={id} className={styles.divider} role="separator">
      New · {count}
    </div>
  );
}
