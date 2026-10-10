import type { ReactNode } from 'react';
import styles from './KeyStrip.module.css';

/** A quiet strip under a list with its keyboard shortcuts. */
export function KeyStrip({ children }: { children: ReactNode }) {
  return <div className={styles.strip}>{children}</div>;
}
