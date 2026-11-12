import type { ReactNode } from 'react';
import styles from './SearchResultLayout.module.css';

/**
 * A found issue on the Search page: its row as every list draws it, and
 * under it the line saying where else it matched.
 */
export function SearchResultLayout({
  row,
  line,
}: {
  row: ReactNode;
  line: ReactNode;
}) {
  return (
    <div data-testid="search-result" className={styles.result}>
      <div className={styles.row}>{row}</div>
      <div className={styles.line}>{line}</div>
    </div>
  );
}
