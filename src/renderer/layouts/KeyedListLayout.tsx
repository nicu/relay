import type { MouseEventHandler, ReactNode } from 'react';
import styles from './KeyedListLayout.module.css';

/**
 * A list or board (Inbox, My work), with a bulk bar floating over its bottom while rows are ticked.
 */
export function KeyedListLayout({
  list,
  bulkBar,
  onListMouseDown,
}: {
  list: ReactNode;
  bulkBar?: ReactNode;
  /** A press anywhere on the list or board (its empty space deselects). */
  onListMouseDown?: MouseEventHandler;
}) {
  return (
    <div data-testid="keyed-list" className={styles.list}>
      <div className={styles.body} onMouseDown={onListMouseDown}>
        {list}
      </div>
      {bulkBar && (
        <div data-testid="keyed-list-bulk" className={styles.bulk}>
          {bulkBar}
        </div>
      )}
    </div>
  );
}
