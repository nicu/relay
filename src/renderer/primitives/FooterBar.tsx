import type { ReactNode } from 'react';
import styles from './FooterBar.module.css';

/** A panel's bottom strip of actions, with a hairline above. */
export function FooterBar({ children }: { children: ReactNode }) {
  return <div className={styles.bar}>{children}</div>;
}
