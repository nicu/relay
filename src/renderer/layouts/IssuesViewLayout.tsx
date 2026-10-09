import type { ReactNode } from 'react';
import styles from './IssuesViewLayout.module.css';

interface IssuesViewLayoutProps {
  header: ReactNode;
  /** Floats under the header's right end (the Display popover). */
  headerPopover?: ReactNode;
  body: ReactNode;
}

/** A view header over a body that fills the rest and scrolls on its own. */
export function IssuesViewLayout({
  header,
  headerPopover,
  body,
}: IssuesViewLayoutProps) {
  return (
    <div className={styles.view}>
      <div className={styles.header}>
        {header}
        {headerPopover && <div className={styles.popover}>{headerPopover}</div>}
      </div>
      <div className={styles.body}>{body}</div>
    </div>
  );
}
