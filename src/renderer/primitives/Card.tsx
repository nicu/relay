import type { ReactNode } from 'react';
import styles from './Card.module.css';

/** Raised panel: region surface, 10px radius, 16px padding, 12px rhythm. */
export function Card({ children }: { children: ReactNode }) {
  return <div className={styles.card}>{children}</div>;
}
