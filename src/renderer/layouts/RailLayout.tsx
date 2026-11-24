import type { ReactNode } from 'react';
import styles from './RailLayout.module.css';

/** The issue page's right panel: its sections stacked, scrolling together. */
export function RailLayout({ children }: { children: ReactNode }) {
  return (
    <div data-testid="issue-rail" className={styles.rail}>
      {children}
    </div>
  );
}
