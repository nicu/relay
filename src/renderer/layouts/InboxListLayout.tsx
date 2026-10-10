import type { ReactNode } from 'react';
import styles from './InboxListLayout.module.css';

/** The inbox list over its shortcut strip, with the bulk bar floating above both. */
export function InboxListLayout({
  list,
  keys,
  bulkBar,
}: {
  list: ReactNode;
  keys: ReactNode;
  bulkBar?: ReactNode;
}) {
  return (
    <div className={styles.inbox}>
      {list}
      {keys}
      {bulkBar && <div className={styles.bulk}>{bulkBar}</div>}
    </div>
  );
}
