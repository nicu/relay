import styles from './SiteMark.module.css';

/**
 * A Jira site's mark: its initials on the accent, in a rounded square (the
 * account switcher's, as a Linear workspace's).
 */
export function SiteMark({ initials }: { initials: string }) {
  return (
    <span className={styles.mark} aria-hidden="true">
      {initials}
    </span>
  );
}
