import type { ReactNode, Ref } from 'react';
import styles from './IssuesViewLayout.module.css';

interface IssuesViewLayoutProps {
  header: ReactNode;
  body: ReactNode;
  /** The view itself, for measuring its width. */
  viewRef?: Ref<HTMLDivElement>;
}

/** A view header over a body that fills the rest and scrolls on its own. */
export function IssuesViewLayout({
  header,
  body,
  viewRef,
}: IssuesViewLayoutProps) {
  return (
    <div ref={viewRef} className={styles.view}>
      <div className={styles.header}>{header}</div>
      <div className={styles.body}>{body}</div>
    </div>
  );
}
