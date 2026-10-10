import type { ReactNode } from 'react';
import styles from './TimeColumn.module.css';

interface TimeColumnProps {
  today?: boolean;
  children?: ReactNode;
}

/** A day's column on the time grid: hour lines every --hour-h, today tinted. */
export function TimeColumn({ today, children }: TimeColumnProps) {
  return (
    <div className={today ? `${styles.column} ${styles.today}` : styles.column}>
      {children}
    </div>
  );
}
