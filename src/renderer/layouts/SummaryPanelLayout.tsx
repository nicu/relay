import type { ReactNode } from 'react';
import styles from './SummaryPanelLayout.module.css';

/** A side panel's summary sections, stacked, scrolling together (the Timesheet's time). */
export function SummaryPanelLayout({ children }: { children: ReactNode }) {
  return <div className={styles.summary}>{children}</div>;
}
