import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './TimeColumn.module.css';

interface TimeColumnProps {
  testId?: TestId;
  today?: boolean;
  /** A day off: shaded. */
  off?: boolean;
  /** A day not worked (a weekend): barely shaded. */
  rest?: boolean;
  children?: ReactNode;
}

/** A day's column on the time grid: hour lines every --hour-h, today tinted, a day off or not worked shaded. */
export function TimeColumn({
  testId,
  today,
  off,
  rest,
  children,
}: TimeColumnProps) {
  const className = [
    styles.column,
    rest && styles.rest,
    off && styles.off,
    today && styles.today,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'time-column')} className={className}>
      {children}
    </div>
  );
}
