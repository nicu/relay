import type { ReactNode } from 'react';
import styles from './IssueRailLayout.module.css';

/**
 * The issue page's right panel: its sections stacked, scrolling together,
 * under an optional header (an epic page's `Epic | KEY` switch).
 */
export function IssueRailLayout({
  header,
  children,
}: {
  header?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.panel}>
      {header}
      <div className={styles.rail}>{children}</div>
    </div>
  );
}
