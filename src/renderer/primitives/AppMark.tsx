import styles from './AppMark.module.css';

interface AppMarkProps {
  /** `sm`: 18px title-bar mark. `lg`: 64px hero icon. */
  size?: 'sm' | 'lg';
}

/**
 * The app's mark (assets/icons/icon.svg) drawn inline: a black tile, a white
 * ticket and the arrow that passes it on, in black and white in every theme
 * like the Dock and window icons (tokens `--mark-*`).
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
      <path d="M23 32h17M33.5 25.5 40 32l-6.5 6.5" className={styles.arrow} />
    </svg>
  );
}
