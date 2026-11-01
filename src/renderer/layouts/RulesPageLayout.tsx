import type { ReactNode, Ref } from 'react';
import styles from './RulesPageLayout.module.css';

interface RulesPageLayoutProps {
  header: ReactNode;
  list: ReactNode;
  footer: ReactNode;
  /** The list's key strip, under everything. */
  keys?: ReactNode;
  /** Dialogs over the window (import, confirm). */
  overlay?: ReactNode;
  /** The page itself, for measuring its width. */
  pageRef?: Ref<HTMLDivElement>;
}

/** The Rules page: header, the list filling the rest, footer and key strips. */
export function RulesPageLayout({
  header,
  list,
  footer,
  keys,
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
      {keys}
      {overlay}
    </div>
  );
}
