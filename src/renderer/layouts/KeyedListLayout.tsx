import type { ReactNode } from 'react';
import styles from './KeyedListLayout.module.css';

/**
 * A list or board over its key strip (Inbox, My work), with a bulk bar floating above both while rows are ticked.
 */
export function KeyedListLayout({
  list,
  keys,
  bulkBar,
}: {
  list: ReactNode;
  keys: ReactNode;
  bulkBar?: ReactNode;
}) {
  return (
    <div data-testid="keyed-list" className={styles.list}>
      {list}
      {keys}
      {bulkBar && (
        <div data-testid="keyed-list-bulk" className={styles.bulk}>
          {bulkBar}
        </div>
      )}
    </div>
  );
}
