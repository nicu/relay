import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './GridHeaderCell.module.css';

interface GridHeaderCellProps {
  testId?: TestId;
  /** Hairline on the left, between columns. */
  divider?: boolean;
  children?: ReactNode;
}

/** A column header on a time grid: opaque area tone with a hairline under it. */
export function GridHeaderCell({
  testId,
  divider,
  children,
}: GridHeaderCellProps) {
  return (
    <div
      {...testAttrs(testId)}
      className={divider ? `${styles.cell} ${styles.divider}` : styles.cell}
    >
      {children}
    </div>
  );
}
