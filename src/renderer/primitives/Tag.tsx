import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Tag.module.css';

/** Quiet text beside a rule: a small outlined tag (`on change`, `default`). */
export function Tag({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <span {...testAttrs(testId, 'rule-tag')} className={styles.outline}>
      {children}
    </span>
  );
}
