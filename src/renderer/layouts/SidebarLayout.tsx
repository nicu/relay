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
    <div data-testid="sidebar" className={styles.sidebar}>
      <div data-testid="sidebar-tree" className={styles.tree}>
        {tree}
      </div>
      {footer && (
        <div data-testid="sidebar-footer" className={styles.footer}>
          {footer}
        </div>
      )}
    </div>
  );
}
