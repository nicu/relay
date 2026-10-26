import type { ReactNode, Ref } from 'react';
import styles from './IssuesViewLayout.module.css';

interface IssuesViewLayoutProps {
  header: ReactNode;
  /** Under the header, over the body: the filter bar. */
  toolbar?: ReactNode;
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
  body,
  viewRef,
}: IssuesViewLayoutProps) {
  return (
    <div ref={viewRef} className={styles.view}>
      <div className={styles.header}>{header}</div>
      {toolbar && <div className={styles.header}>{toolbar}</div>}
      <div className={styles.body}>{body}</div>
    </div>
  );
}
