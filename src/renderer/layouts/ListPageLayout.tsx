import type { ReactNode, Ref } from 'react';
import styles from './ListPageLayout.module.css';

interface ListPageLayoutProps {
  header?: ReactNode;
  /** Under the header, over the body: the filter bar. */
  toolbar?: ReactNode;
  /** Under the toolbar: a row of filters (the Search page's pills). */
  filters?: ReactNode;
  /** Under the toolbar, over the filter bar: notices about the view (a day off), stacked apart. */
  notice?: ReactNode;
  body: ReactNode;
  /** Under the body: a strip about the list (how the Rules page's rules combine). */
  footer?: ReactNode;
  /** Dialogs over the window (an import's checklist). */
  overlay?: ReactNode;
  /** The view itself, for measuring its width. */
  viewRef?: Ref<HTMLDivElement>;
  /** The page's test id (`rules-page`); its regions' follow (`rules-page-body`). */
  testId?: string;
}

/**
 * Every page that is a header over a list (Inbox, My work, the issue
 * views, Rules, Skills, Playbooks, Errors, Captures, Search, Activity, the
 * Timesheet): the header (and its filter bar, pills, notice) over a body
 * that fills the rest and scrolls on its own, then an optional footer.
 */
export function ListPageLayout({
  header,
  toolbar,
  filters,
  notice,
  body,
  footer,
  overlay,
  viewRef,
  testId = 'list-page',
}: ListPageLayoutProps) {
  return (
    <div data-testid={testId} ref={viewRef} className={styles.view}>
      {header && (
        <div data-testid={`${testId}-top`} className={styles.header}>
          {header}
        </div>
      )}
      {toolbar && (
        <div data-testid={`${testId}-toolbar`} className={styles.header}>
          {toolbar}
        </div>
      )}
      {notice && (
        <div data-testid={`${testId}-notice`} className={styles.notice}>
          {notice}
        </div>
      )}
      {filters && (
        <div data-testid={`${testId}-filters`} className={styles.filters}>
          {filters}
        </div>
      )}
      <div data-testid={`${testId}-body`} className={styles.body}>
        {body}
      </div>
      {footer && <div className={styles.header}>{footer}</div>}
      {overlay}
    </div>
  );
}
