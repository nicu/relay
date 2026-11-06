import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './MonthCell.module.css';

interface MonthCellProps {
  testId?: TestId;
  today?: boolean;
  /** A day from the neighbouring month, shown dimmed. */
  outside?: boolean;
  /** A day off: shaded. */
  off?: boolean;
  /** A day not worked (a weekend): barely shaded. */
  rest?: boolean;
  /** The keyboard's day (an issue calendar's cursor), while its grid has focus: ringed. */
  cursor?: boolean;
  children?: ReactNode;
}

/** One day on the month grid: hairlines right and below, today tinted, a day off or not worked shaded. */
export function MonthCell({
  testId,
  today,
  outside,
  off,
  rest,
  cursor,
  children,
}: MonthCellProps) {
  const className = [
    styles.cell,
    rest && styles.rest,
    off && styles.off,
    today && styles.today,
    outside && styles.outside,
    cursor && styles.cursor,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'month-cell')} className={className}>
      {children}
    </div>
  );
}
