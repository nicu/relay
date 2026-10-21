import type { ReactNode, Ref } from 'react';
import styles from './RulesPageLayout.module.css';

interface RulesPageLayoutProps {
  header: ReactNode;
  list: ReactNode;
  footer: ReactNode;
  /** Dialogs over the window (dry run, import, confirm). */
  overlay?: ReactNode;
  /** The page itself, for measuring its width. */
  pageRef?: Ref<HTMLDivElement>;
}

/** The Rules page: header, the list filling the rest, footer strip. */
export function RulesPageLayout({
  header,
  list,
  footer,
  overlay,
  pageRef,
}: RulesPageLayoutProps) {
  return (
    <div ref={pageRef} className={styles.page}>
      {header}
      <div className={styles.list}>{list}</div>
      {footer}
      {overlay}
    </div>
  );
}
