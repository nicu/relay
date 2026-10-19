import type { ReactNode } from 'react';
import styles from './EpicTimelineLayout.module.css';

/**
 * An epic's Timeline, in its page's scroll: the burn-up in the list's
 * gutters, as wide as the list, then the Gantt's column titles over its rows.
 */
export function EpicTimelineLayout({
  chart,
  head,
  rows,
}: {
  chart?: ReactNode;
  /** The Gantt's column titles. */
  head: ReactNode;
  /** The Gantt's rows (a list in the page's scroll). */
  rows: ReactNode;
}) {
  return (
    <div className={styles.timeline}>
      {chart && <div className={styles.chart}>{chart}</div>}
      <div className={styles.gantt}>
        {head}
        {rows}
      </div>
    </div>
  );
}
