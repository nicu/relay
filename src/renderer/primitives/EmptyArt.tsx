import styles from './EmptyArt.module.css';

/**
 * The empty right panel's drawing (reference/empty-state): `pick`, a list
 * with one row picked beside the dashed panel it would open in; `fetch`
 * (reference/epic-load), a download arrow beside a list whose last row is
 * still dashed.
 */
export function EmptyArt({ variant = 'pick' }: { variant?: 'pick' | 'fetch' }) {
  if (variant === 'fetch') {
    return (
      <svg
        className={styles.art}
        viewBox="0 0 96 64"
        fill="none"
        aria-hidden="true"
      >
        <rect
          className={styles.row}
          x="4"
          y="10"
          width="22"
          height="22"
          rx="5"
        />
        <path className={styles.arrow} d="M15 15v12M10.5 22.5 15 27l4.5-4.5" />
        <path className={styles.dash} d="M30 21h8" />
        <rect
          className={styles.row}
          x="42"
          y="6"
          width="50"
          height="10"
          rx="3"
        />
        <rect
          className={styles.row}
          x="42"
          y="22"
          width="50"
          height="10"
          rx="3"
        />
        <rect
          className={styles.dash}
          x="42"
          y="38"
          width="50"
          height="10"
          rx="3"
        />
        <circle className={styles.dot} cx="48" cy="11" r="2" />
        <path className={styles.text} d="M54 11h24" />
        <circle className={styles.dot} cx="48" cy="27" r="2" />
        <path className={styles.text} d="M54 27h18" />
        <circle className={styles.mark} cx="48" cy="43" r="2" />
      </svg>
    );
  }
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
