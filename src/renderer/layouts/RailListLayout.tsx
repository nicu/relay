import type { ReactNode } from 'react';
import styles from './RailListLayout.module.css';

/**
 * A virtual list inside a rail section: as tall as the rows it shows
 * (`height`, from row tokens), scrolling past that.
 */
export function RailListLayout({
  height,
  children,
}: {
  height: number;
  children: ReactNode;
}) {
  return (
    <div className={styles.list} style={{ height }}>
      {children}
    </div>
  );
}
