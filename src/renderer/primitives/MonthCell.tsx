import type { ReactNode } from 'react';
import styles from './MonthCell.module.css';

interface MonthCellProps {
  today?: boolean;
  /** A day from the neighbouring month, shown dimmed. */
  outside?: boolean;
  children?: ReactNode;
}

/** One day on the month grid: hairlines right and below, today tinted. */
export function MonthCell({ today, outside, children }: MonthCellProps) {
  const className = [
    styles.cell,
    today && styles.today,
    outside && styles.outside,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
