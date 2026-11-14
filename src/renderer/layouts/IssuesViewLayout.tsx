import type { ReactNode, Ref } from 'react';
import styles from './IssuesViewLayout.module.css';

interface IssuesViewLayoutProps {
  header: ReactNode;
  /** Under the header, over the body: the filter bar. */
  toolbar?: ReactNode;
  /** Over the body, under the toolbar: a notice about the view (a day off). */
  notice?: ReactNode;
  body: ReactNode;
  /** The view itself, for measuring its width. */
  viewRef?: Ref<HTMLDivElement>;
}

/**
 * A view header (and its filter bar) over a body that fills the rest and
 * scrolls on its own.
 */
export function IssuesViewLayout({
  header,
  toolbar,
  notice,
  body,
  viewRef,
}: IssuesViewLayoutProps) {
  return (
    <div data-testid="issues-view" ref={viewRef} className={styles.view}>
      <div data-testid="issues-view-header" className={styles.header}>
        {header}
      </div>
      {toolbar && (
        <div data-testid="issues-view-toolbar" className={styles.header}>
          {toolbar}
        </div>
      )}
      {notice && (
        <div data-testid="issues-view-notice" className={styles.notice}>
          {notice}
        </div>
      )}
      <div data-testid="issues-view-body" className={styles.body}>
        {body}
      </div>
    </div>
  );
}
