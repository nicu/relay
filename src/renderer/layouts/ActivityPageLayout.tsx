import type { KeyboardEventHandler, ReactNode } from 'react';
import styles from './ActivityPageLayout.module.css';

/**
 * Activity's charts, one under another in one scroll, with a notice over
 * them; the scroll takes focus, so the page's keys work after a click.
 */
export function ActivityPageLayout({
  notice,
  charts,
  onKeyDown,
}: {
  notice?: ReactNode;
  charts: ReactNode;
  onKeyDown?: KeyboardEventHandler;
}) {
  return (
    <div
      data-testid="activity-page"
      className={styles.page}
      tabIndex={0}
      data-page-keys
      onKeyDown={onKeyDown}
    >
      {notice}
      {charts}
    </div>
  );
}
