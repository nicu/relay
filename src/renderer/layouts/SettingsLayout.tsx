import type { ReactNode, Ref } from 'react';
import { Surface } from '../primitives';
import styles from './SettingsLayout.module.css';

/**
 * The Settings sheet's inside:  ┌ title  ┬──────────────────┐
 *                               │ search │  header          │
 *                               │ nav    │  page (scrolls)  │
 *                               └────────┴──────────────────┘
 */
export function SettingsLayout({
  title,
  search,
  nav,
  header,
  page,
  contentRef,
}: {
  title: ReactNode;
  search: ReactNode;
  nav: ReactNode;
  /** The page's title: stays put while the page scrolls under it. */
  header: ReactNode;
  page: ReactNode;
  /** The scrolling page column. */
  contentRef?: Ref<HTMLDivElement>;
}) {
  return (
    <>
      <Surface
        testId="settings-nav"
        as="nav"
        tone="side"
        edge="right"
        label="Settings sections"
        className={styles.column}
      >
        <div data-testid="settings-title" className={styles.title}>
          {title}
        </div>
        <div data-testid="settings-search" className={styles.search}>
          {search}
        </div>
        {nav}
      </Surface>
      <div data-testid="settings-main" className={styles.main}>
        <div data-testid="settings-header" className={styles.header}>
          {header}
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
    </>
  );
}
