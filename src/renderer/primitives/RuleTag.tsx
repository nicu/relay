import type { ReactNode } from 'react';
import styles from './RuleTag.module.css';

/** Quiet text beside a rule: a small outlined tag (`on change`, `default`). */
export function RuleTag({ children }: { children: ReactNode }) {
  return <span className={styles.outline}>{children}</span>;
}
