import type { ReactNode } from 'react';
import styles from './KeyedListLayout.module.css';

/**
 * A list or board over its key strip (Needs me, a dry run, My work,
 * Searched for), with a bulk bar floating above both while rows are ticked.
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
    <div className={styles.list}>
      {list}
      {keys}
      {bulkBar && <div className={styles.bulk}>{bulkBar}</div>}
    </div>
  );
}
