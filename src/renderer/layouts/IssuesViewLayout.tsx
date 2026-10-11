import type { ReactNode } from 'react';
import styles from './IssuesViewLayout.module.css';

interface IssuesViewLayoutProps {
  header: ReactNode;
  body: ReactNode;
}

/** A view header over a body that fills the rest and scrolls on its own. */
export function IssuesViewLayout({ header, body }: IssuesViewLayoutProps) {
  return (
    <div className={styles.view}>
      <div className={styles.header}>{header}</div>
      <div className={styles.body}>{body}</div>
    </div>
  );
}
