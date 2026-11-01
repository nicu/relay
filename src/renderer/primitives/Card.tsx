import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Card.module.css';

/**
 * Raised panel: region surface, 10px radius. `default`: 16px padding, 12px
 * rhythm. `list`: no padding, its rows drawing their own hairlines (a
 * settings group).
 */
export function Card({
  testId,
  variant = 'default',
  children,
}: {
  testId?: TestId;
  variant?: 'default' | 'list';
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId)}
      className={
        variant === 'list' ? `${styles.card} ${styles.list}` : styles.card
      }
    >
      {children}
    </div>
  );
}
