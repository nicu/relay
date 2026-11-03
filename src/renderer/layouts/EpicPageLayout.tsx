import type { MouseEventHandler, ReactNode } from 'react';
import styles from './EpicPageLayout.module.css';

interface EpicPageLayoutProps {
  /** The breadcrumb and actions. */
  header: ReactNode;
  /** Title and summary. */
  head: ReactNode;
  /** Status, lead, target, versions, size. */
  labels?: ReactNode;
  progress?: ReactNode;
  /** Over the issues, sticking at the top once the head scrolls away. */
  toolbar?: ReactNode;
  /** The issues, as a list or a board (switched from the header). */
  body: ReactNode;
  /** The list's or board's key strip, under the scroll. */
  keys?: ReactNode;
  /**
   * `flow`: the body is part of the page's scroll (a list with `outerScroll`);
   * `fill`: the
   * body is exactly the scroll box tall once the head has scrolled away, and
   * scrolls on its own (the board's columns).
   */
  fit: 'flow' | 'fill';
  /** A press anywhere in the body, down to the page's bottom (empty space deselects). */
  onBodyMouseDown?: MouseEventHandler;
}

/**
 * An epic's page: the header, then one scroll of the title, labels and
 * progress, and its issues under them.
 */
export function EpicPageLayout({
  header,
  head,
  labels,
  progress,
  toolbar,
  body,
  keys,
  fit,
  onBodyMouseDown,
}: EpicPageLayoutProps) {
  return (
    <div data-testid="epic-page" className={styles.page}>
      {header}
      <div className={styles.scroll}>
        <div data-testid="epic-page-top" className={styles.top}>
          {head}
          {labels}
          {progress}
        </div>
        <section
          data-testid="epic-page-issues"
          className={
            fit === 'fill' ? `${styles.issues} ${styles.fill}` : styles.issues
          }
        >
          {toolbar && (
            <div data-testid="epic-page-toolbar" className={styles.toolbar}>
              {toolbar}
            </div>
          )}
          <div
            data-testid="epic-page-body"
            className={styles.body}
            onMouseDown={onBodyMouseDown}
          >
            {body}
          </div>
        </section>
      </div>
      {keys}
    </div>
  );
}
