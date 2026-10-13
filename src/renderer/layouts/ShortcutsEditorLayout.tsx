import type { ReactNode } from 'react';
import styles from './ShortcutsEditorLayout.module.css';

/** The shortcuts editor: the search, its groups in a column, then the footer. */
export function ShortcutsEditorLayout({
  search,
  groups,
  footer,
}: {
  search: ReactNode;
  groups: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className={styles.editor}>
      {search}
      {groups}
      <div className={styles.footer}>{footer}</div>
    </div>
  );
}
