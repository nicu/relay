import type { ReactNode } from 'react';
import styles from './GridHeaderCell.module.css';

interface GridHeaderCellProps {
  /** Hairline on the left, between columns. */
  divider?: boolean;
  children?: ReactNode;
}

/** A column header on a time grid: opaque area tone with a hairline under it. */
export function GridHeaderCell({ divider, children }: GridHeaderCellProps) {
  return (
    <div className={divider ? `${styles.cell} ${styles.divider}` : styles.cell}>
      {children}
    </div>
  );
}
