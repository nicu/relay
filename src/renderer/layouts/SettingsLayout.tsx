import type { ReactNode, Ref } from 'react';
import styles from './SettingsLayout.module.css';

/**
 * A settings page, in the window's page card: its title over one scroll,
 * both in a centred column. The sections are the sidebar's
 * (`SettingsSidebarLayout`).
 *                               ┌──────────────────────────┐
 *                               │      header              │
 *                               │      page (scrolls)      │
 *                               └──────────────────────────┘
 */
export function SettingsLayout({
  header,
  page,
  contentRef,
}: {
  /** The page's title: stays put while the page scrolls under it. */
  header: ReactNode;
  page: ReactNode;
  /** The scrolling page column. */
  contentRef?: Ref<HTMLDivElement>;
}) {
  return (
    <div data-testid="settings-main" className={styles.main}>
      <div data-testid="settings-header" className={styles.header}>
        <div className={styles.column}>{header}</div>
      </div>
      <div
        data-testid="settings-content"
        ref={contentRef}
        className={styles.content}
      >
        <div data-testid="settings-page" className={styles.page}>
          {page}
        </div>
      </div>
    </div>
  );
}
