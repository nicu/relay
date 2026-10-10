import type { ReactNode } from 'react';
import styles from './Quote.module.css';

/** Quoted text someone wrote (a comment), on a raised box. */
export function Quote({ children }: { children: ReactNode }) {
  return <span className={styles.quote}>{children}</span>;
}
