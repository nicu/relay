import type { ReactNode, Ref } from 'react';
import { Surface } from '../primitives';
import styles from './SettingsLayout.module.css';

/**
 * The Settings sheet's inside:  ┌ title  ┬──────────────────┐
 *                               │ search │  page (scrolls)  │
 *                               │ nav    │                  │
 *                               └────────┴──────────────────┘
 */
export function SettingsLayout({
  title,
  search,
  nav,
  page,
  contentRef,
}: {
  title: ReactNode;
  search: ReactNode;
  nav: ReactNode;
  page: ReactNode;
  /** The scrolling page column. */
  contentRef?: Ref<HTMLDivElement>;
}) {
  return (
    <>
      <Surface
        as="nav"
        tone="side"
        edge="right"
        label="Settings sections"
        className={styles.column}
      >
        <div className={styles.title}>{title}</div>
        <div className={styles.search}>{search}</div>
        {nav}
      </Surface>
      <div ref={contentRef} className={styles.content}>
        <div className={styles.page}>{page}</div>
      </div>
    </>
  );
}
