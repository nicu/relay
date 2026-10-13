import type { ReactNode } from 'react';
import styles from './EpicPageLayout.module.css';

interface EpicPageLayoutProps {
  /** The breadcrumb and actions. */
  header: ReactNode;
  /** Title and summary. */
  head: ReactNode;
  /** Status, lead, target, versions, size. */
  labels?: ReactNode;
  progress?: ReactNode;
  tabs: ReactNode;
  /** The open tab. */
  body: ReactNode;
  /**
   * The body scrolls in the page's gutters (Activity); otherwise it fills
   * the rest and scrolls on its own (a virtual list, the board).
   */
  scroll?: boolean;
}

/**
 * An epic's page: a header, then the title, labels and progress, the tab
 * bar, and the open tab filling what's left, all within the page's gutters.
 */
export function EpicPageLayout({
  header,
  head,
  labels,
  progress,
  tabs,
  body,
  scroll,
}: EpicPageLayoutProps) {
  return (
    <div className={styles.page}>
      {header}
      <div className={styles.top}>
        {head}
        {labels}
        {progress}
      </div>
      <div className={styles.tabs}>{tabs}</div>
      <div className={scroll ? `${styles.body} ${styles.scroll}` : styles.body}>
        {body}
      </div>
    </div>
  );
}
