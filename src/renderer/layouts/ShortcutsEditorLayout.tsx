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
    <div data-testid="shortcuts-editor" className={styles.editor}>
      {search}
      {groups}
      <div data-testid="shortcuts-editor-footer" className={styles.footer}>
        {footer}
      </div>
    </div>
  );
}
