import type { ReactNode, Ref } from 'react';
import styles from './RulesPageLayout.module.css';

interface RulesPageLayoutProps {
  header: ReactNode;
  list: ReactNode;
  footer: ReactNode;
  /** Dialogs over the window (import, confirm). */
  overlay?: ReactNode;
  /** The page itself, for measuring its width. */
  pageRef?: Ref<HTMLDivElement>;
  /** The page's test id (`rules-page`, `knowledge-page`). */
  testId?: string;
}

/** The Rules page: header, the list filling the rest, and its footer. */
export function RulesPageLayout({
  header,
  list,
  footer,
  overlay,
  pageRef,
  testId = 'rules-page',
}: RulesPageLayoutProps) {
  return (
    <div data-testid={testId} ref={pageRef} className={styles.page}>
      {header}
      <div data-testid={`${testId}-list`} className={styles.list}>
        {list}
      </div>
      {footer}
      {overlay}
    </div>
  );
}
