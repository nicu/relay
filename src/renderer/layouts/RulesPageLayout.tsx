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
}

/** The Rules page: header, the list filling the rest, and its footer. */
export function RulesPageLayout({
  header,
  list,
  footer,
  overlay,
  pageRef,
}: RulesPageLayoutProps) {
  return (
    <div data-testid="rules-page" ref={pageRef} className={styles.page}>
      {header}
      <div data-testid="rules-page-list" className={styles.list}>
        {list}
      </div>
      {footer}
      {overlay}
    </div>
  );
}
