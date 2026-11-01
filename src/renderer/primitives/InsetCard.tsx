import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './InsetCard.module.css';

/**
 * An inset box inside a raised one, its regions drawing their own padding
 * and hairlines: a draft's summary over its signals menu.
 */
export function InsetCard({
  testId,
  label,
  children,
}: {
  testId?: TestId;
  label: string;
  children: ReactNode;
}) {
  return (
    <section {...testAttrs(testId)} className={styles.card} aria-label={label}>
      {children}
    </section>
  );
}
