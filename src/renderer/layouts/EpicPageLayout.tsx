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
  /** The tab bar (`PanelTabs`, flush): it sticks under the header. */
  tabs: ReactNode;
  /** The open tab. */
  body: ReactNode;
  /**
   * `flow`: the body is part of the page's scroll (a list with `outerScroll`);
   * `padded`: the same, inside the page's gutters (Activity); `fill`: the
   * tab is exactly the scroll box tall once the head has scrolled away, and
   * the body scrolls on its own (the board's columns).
   */
  fit: 'flow' | 'padded' | 'fill';
}

/**
 * An epic's page: the header, then one scroll of the title, labels and
 * progress, and the tab bar with the open tab under it. The bar sticks under
 * the header once the head has scrolled away, as the issue page's tabs do.
 */
export function EpicPageLayout({
  header,
  head,
  labels,
  progress,
  tabs,
  body,
  fit,
}: EpicPageLayoutProps) {
  return (
    <div className={styles.page}>
      {header}
      <div className={styles.scroll}>
        <div className={styles.top}>
          {head}
          {labels}
          {progress}
        </div>
        <section
          className={
            fit === 'fill' ? `${styles.tabbed} ${styles.fill}` : styles.tabbed
          }
        >
          {tabs}
          <div
            className={
              fit === 'padded' ? `${styles.body} ${styles.padded}` : styles.body
            }
          >
            {body}
          </div>
        </section>
      </div>
    </div>
  );
}
