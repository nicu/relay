import type { ReactNode } from 'react';
import styles from './SidebarLayout.module.css';

/**
 * The sidebar: a header (the account switcher, Search, New issue) over one
 * scrolling tree (pages, pinned and open issues, projects) over a footer
 * pinned to the bottom (the sync status).
 */
export function SidebarLayout({
  header,
  tree,
  footer,
}: {
  header?: ReactNode;
  tree: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div data-testid="sidebar" className={styles.sidebar}>
      {header && (
        <div data-testid="sidebar-header" className={styles.header}>
          {header}
        </div>
      )}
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
