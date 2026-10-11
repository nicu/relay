import type { ReactNode, Ref } from 'react';
import styles from './RulesPageLayout.module.css';

interface RulesPageLayoutProps {
  header: ReactNode;
  templates: ReactNode;
  list: ReactNode;
  footer: ReactNode;
  /** Dialogs over the window (dry run, import, confirm). */
  overlay?: ReactNode;
  /** The page itself, for measuring its width. */
  pageRef?: Ref<HTMLDivElement>;
}

/** Flow → Rules: header, templates row, the list filling the rest, footer strip. */
export function RulesPageLayout({
  header,
  templates,
  list,
  footer,
  overlay,
  pageRef,
}: RulesPageLayoutProps) {
  return (
    <div ref={pageRef} className={styles.page}>
      {header}
      {templates}
      <div className={styles.list}>{list}</div>
      {footer}
      {overlay}
    </div>
  );
}
