import type { ReactNode } from 'react';
import styles from './RuleTag.module.css';

/**
 * Quiet text beside a rule: `outline`, a small outlined tag (`on change`,
 * `default`); `count`, the right-aligned monospace match count (`12× · 30d`).
 */
export function RuleTag({
  variant = 'outline',
  children,
}: {
  variant?: 'outline' | 'count';
  children: ReactNode;
}) {
  return <span className={styles[variant]}>{children}</span>;
}
