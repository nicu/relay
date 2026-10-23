import type { ReactNode } from 'react';
import styles from './TimeColumn.module.css';

interface TimeColumnProps {
  today?: boolean;
  /** A day off: shaded. */
  off?: boolean;
  children?: ReactNode;
}

/** A day's column on the time grid: hour lines every --hour-h, today tinted, a day off shaded. */
export function TimeColumn({ today, off, children }: TimeColumnProps) {
  const className = [styles.column, off && styles.off, today && styles.today]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
