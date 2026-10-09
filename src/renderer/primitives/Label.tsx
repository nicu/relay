import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import styles from './Label.module.css';

interface LabelProps {
  /** Epic identity colour for the leading dot. */
  tone: EpicTone;
  children: ReactNode;
}

/** Outlined pill naming an epic: `● Rewards checkout`. */
export function Label({ tone, children }: LabelProps) {
  return (
    <span className={styles.label}>
      <span className={`${styles.dot} ${styles[`epic${tone}`]}`} />
      <span className={styles.text}>{children}</span>
    </span>
  );
}
