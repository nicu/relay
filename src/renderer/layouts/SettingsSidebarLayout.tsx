import type { ReactNode } from 'react';
import styles from './SettingsSidebarLayout.module.css';

/**
 * The sidebar while Settings shows, in place of the app's (Linear's):
 * Back to app and the search over the sections, which scroll, over the
 * app sidebar's footer.
 */
export function SettingsSidebarLayout({
  back,
  search,
  takesFind,
  nav,
  footer,
}: {
  back: ReactNode;
  /** None on the rail. */
  search?: ReactNode;
  /** ⌘F is the search's (a section's page), not the page's own find. */
  takesFind: boolean;
  nav: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <nav
      data-testid="settings-nav"
      aria-label="Settings sections"
      className={styles.sidebar}
    >
      <div data-testid="settings-sidebar-header" className={styles.header}>
        {back}
        {search && (
          // ⌘F is this search's on a section's page: the page's find waits.
          <div
            data-testid="settings-search"
            data-takes-find={takesFind ? '' : undefined}
            className={styles.search}
          >
            {search}
          </div>
        )}
      </div>
      <div data-testid="settings-sections" className={styles.sections}>
        {nav}
      </div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </nav>
  );
}
