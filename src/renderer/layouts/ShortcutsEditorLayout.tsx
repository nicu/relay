import type { ReactNode } from 'react';
import styles from './ShortcutsEditorLayout.module.css';

/** The shortcuts editor: its groups in a column, then the footer. */
export function ShortcutsEditorLayout({
  groups,
  footer,
}: {
  groups: ReactNode;
  footer: ReactNode;
}) {
  return (
    <div className={styles.editor}>
      {groups}
      <div className={styles.footer}>{footer}</div>
    </div>
  );
}
