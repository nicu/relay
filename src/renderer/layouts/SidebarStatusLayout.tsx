import type { ReactNode } from 'react';
import styles from './SidebarStatusLayout.module.css';

/**
 * The sidebar's footer row: the sync status filling it, then its badges
 * (errors, review). On the rail the badges stack above the status's dot.
 */
export function SidebarStatusLayout({
  status,
  badges,
  compact,
}: {
  status: ReactNode;
  badges?: ReactNode;
  compact: boolean;
}) {
  return (
    <div
      data-testid="sidebar-status"
      className={compact ? `${styles.row} ${styles.rail}` : styles.row}
    >
      {status}
      {badges}
    </div>
  );
}
