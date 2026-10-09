import type { ReactNode } from 'react';
import styles from './PageLayout.module.css';

interface PageLayoutProps {
  header: ReactNode;
  body: ReactNode;
}

/** Main-area page: a header followed by the page body. */
export function PageLayout({ header, body }: PageLayoutProps) {
  return (
    <div className={styles.page}>
      {header}
      {body}
    </div>
  );
}
