import styles from './AppMark.module.css';

interface AppMarkProps {
  /** `sm`: 18px title-bar mark. `lg`: 64px hero icon, with its spark. */
  size?: 'sm' | 'lg';
}

/**
 * The app's mark (assets/icons/icon.svg) drawn inline, so its colours are
 * tokens (`--mark-*`) and follow the theme; features/app-icon.ts gives the
 * Dock and window icons the same colours while the app runs.
 */
export function AppMark({ size = 'sm' }: AppMarkProps) {
  return (
    <svg
      className={`${styles.mark} ${styles[size]}`}
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="14" className={styles.tile} />
      <path
        d="M18 18h28a4 4 0 0 1 4 4v6a4 4 0 0 0 0 8v6a4 4 0 0 1-4 4H18a4 4 0 0 1-4-4v-6a4 4 0 0 0 0-8v-6a4 4 0 0 1 4-4z"
        className={styles.ticket}
      />
      <path d="M23.5 32.5l5.5 5.5 11.5-12" className={styles.check} />
      {size === 'lg' && (
        <path
          d="M50 6c1 5.5 2.5 7 8 8-5.5 1-7 2.5-8 8-1-5.5-2.5-7-8-8 5.5-1 7-2.5 8-8z"
          className={styles.spark}
        />
      )}
    </svg>
  );
}
