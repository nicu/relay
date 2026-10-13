import type { ReactNode } from 'react';
import styles from './Card.module.css';

/**
 * Raised panel: region surface, 10px radius. `default`: 16px padding, 12px
 * rhythm. `list`: no padding, its rows drawing their own hairlines (a
 * settings group).
 */
export function Card({
  variant = 'default',
  children,
}: {
  variant?: 'default' | 'list';
  children: ReactNode;
}) {
  return (
    <div
      className={
        variant === 'list' ? `${styles.card} ${styles.list}` : styles.card
      }
    >
      {children}
    </div>
  );
}
