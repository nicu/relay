import type { ReactNode } from 'react';
import styles from './IssueRailLayout.module.css';

/** The issue page's right panel: its sections stacked, scrolling together. */
export function IssueRailLayout({ children }: { children: ReactNode }) {
  return <div className={styles.rail}>{children}</div>;
}
