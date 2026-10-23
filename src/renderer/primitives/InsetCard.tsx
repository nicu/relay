import type { ReactNode } from 'react';
import styles from './InsetCard.module.css';

/**
 * An inset box inside a raised one, its regions drawing their own padding
 * and hairlines: a draft's summary over its signals menu.
 */
export function InsetCard({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.card} aria-label={label}>
      {children}
    </section>
  );
}
