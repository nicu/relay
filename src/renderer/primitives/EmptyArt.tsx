import styles from './EmptyArt.module.css';

/**
 * The empty right panel's drawing (reference/empty-state): a list with one
 * row picked, beside the dashed panel it would open in.
 */
export function EmptyArt() {
  return (
    <svg
      className={styles.art}
      viewBox="0 0 82 52"
      fill="none"
      aria-hidden="true"
    >
      <rect className={styles.row} x="1" y="1" width="50" height="10" rx="3" />
      <rect
        className={styles.picked}
        x="1"
        y="21"
        width="50"
        height="10"
        rx="3"
      />
      <circle className={styles.mark} cx="7" cy="26" r="1.6" />
      <path className={styles.mark} d="M12 26h26" />
      <rect className={styles.row} x="1" y="41" width="50" height="10" rx="3" />
      <path className={styles.dash} d="M53 26h8" />
      <rect
        className={styles.dash}
        x="63"
        y="1"
        width="18"
        height="50"
        rx="3"
      />
    </svg>
  );
}
