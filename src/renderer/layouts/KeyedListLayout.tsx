import type { MouseEventHandler, ReactNode } from 'react';
import styles from './KeyedListLayout.module.css';

/**
 * A list or board over its key strip (Inbox, My work), with a bulk bar floating above both while rows are ticked.
 */
export function KeyedListLayout({
  list,
  keys,
  bulkBar,
  onListMouseDown,
}: {
  list: ReactNode;
  keys: ReactNode;
  bulkBar?: ReactNode;
  /** A press anywhere on the list or board (its empty space deselects). */
  onListMouseDown?: MouseEventHandler;
}) {
  return (
    <div data-testid="keyed-list" className={styles.list}>
      <div className={styles.body} onMouseDown={onListMouseDown}>
        {list}
      </div>
      {keys}
      {bulkBar && (
        <div data-testid="keyed-list-bulk" className={styles.bulk}>
          {bulkBar}
        </div>
      )}
    </div>
  );
}
