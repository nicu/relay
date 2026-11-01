import type { ReactNode, Ref } from 'react';
import styles from './EpicTimelineLayout.module.css';

/**
 * An epic's Timeline, in its page's scroll: the burn-up in the list's
 * gutters, as wide as the list, then the Gantt's column titles over its rows.
 */
export function EpicTimelineLayout({
  chart,
  head,
  rows,
  ganttRef,
}: {
  chart?: ReactNode;
  /** The Gantt's column titles. */
  head: ReactNode;
  /** The Gantt's rows (a list in the page's scroll). */
  rows: ReactNode;
  /** The Gantt (head and rows), whose weeks zoom and scroll together. */
  ganttRef?: Ref<HTMLDivElement>;
}) {
  return (
    <div data-testid="epic-timeline" className={styles.timeline}>
      {chart && (
        <div data-testid="epic-timeline-chart" className={styles.chart}>
          {chart}
        </div>
      )}
      <div
        data-testid="epic-timeline-gantt"
        ref={ganttRef}
        className={styles.gantt}
      >
        {head}
        {rows}
      </div>
    </div>
  );
}
