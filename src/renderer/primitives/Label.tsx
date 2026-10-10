import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import styles from './Label.module.css';

interface LabelProps {
  /** Epic identity colour for the leading dot. */
  tone?: EpicTone;
  /** A leading icon instead of the dot. */
  icon?: ReactNode;
  children: ReactNode;
}

/** Outlined pill: an epic (`● Rewards checkout`) or a kind (`⟳ Status changes`). */
export function Label({ tone, icon, children }: LabelProps) {
  return (
    <span className={styles.label}>
      {icon ??
        (tone && <span className={`${styles.dot} ${styles[`epic${tone}`]}`} />)}
      <span className={styles.text}>{children}</span>
    </span>
  );
}
