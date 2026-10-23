import type { ReactNode } from 'react';
import styles from './TimeColumn.module.css';

interface TimeColumnProps {
  today?: boolean;
  /** A day off: shaded. */
  off?: boolean;
  /** A day not worked (a weekend): barely shaded. */
  rest?: boolean;
  children?: ReactNode;
}

/** A day's column on the time grid: hour lines every --hour-h, today tinted, a day off or not worked shaded. */
export function TimeColumn({ today, off, rest, children }: TimeColumnProps) {
  const className = [
    styles.column,
    rest && styles.rest,
    off && styles.off,
    today && styles.today,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
