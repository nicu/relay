import type { ReactNode } from 'react';
import { Text } from './Text';
import styles from './Facts.module.css';

export interface Fact {
  label: string;
  /** Drawn by the caller (`Text` in the variant it needs: mono, detail…). */
  value: ReactNode;
}

/**
 * Labelled facts, a label column beside their values ("Site", "Client",
 * "Branch"): a definition list. `wide` gives labels a fixed column and more
 * air (a setup card); otherwise they take what they need (a request, a draft's
 * basis). `small` labels are meta-sized.
 */
export function Facts({
  items,
  wide = false,
  small = false,
}: {
  items: Fact[];
  wide?: boolean;
  small?: boolean;
}) {
  return (
    <dl className={wide ? `${styles.facts} ${styles.wide}` : styles.facts}>
      {items.map((item) => (
        <div key={item.label} className={styles.fact}>
          <dt>
            <Text variant={small ? 'meta' : 'detailMuted'}>{item.label}</Text>
          </dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
