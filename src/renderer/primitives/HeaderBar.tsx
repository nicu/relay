import type { ReactNode } from 'react';
import styles from './HeaderBar.module.css';

/** A view's 40px header strip with a hairline under it. */
export function HeaderBar({ children }: { children: ReactNode }) {
  return <div className={styles.bar}>{children}</div>;
}
