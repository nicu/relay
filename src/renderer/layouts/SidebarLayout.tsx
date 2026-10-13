import type { ReactNode } from 'react';
import styles from './SidebarLayout.module.css';

/**
 * The sidebar: one scrolling tree (pages, pinned and open issues, epics)
 * over a footer pinned to the bottom (the Settings button).
 */
export function SidebarLayout({
  tree,
  footer,
}: {
  tree: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className={styles.sidebar}>
      <div className={styles.tree}>{tree}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
