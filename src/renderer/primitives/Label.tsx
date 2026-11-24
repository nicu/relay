import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import { testAttrs, type TestId } from './testId';
import styles from './Label.module.css';
import tones from './tones.module.css';

interface LabelProps {
  testId?: TestId;
  /** Epic identity colour for the leading dot. */
  tone?: EpicTone;
  /** A leading icon instead of the dot. */
  icon?: ReactNode;
  /** Its tooltip, where it may be cut. */
  title?: string;
  children: ReactNode;
}

/** Outlined pill: an epic (`● Supplier portal`) or a kind (`⟳ Status changes`). */
export function Label({ testId, tone, icon, title, children }: LabelProps) {
  return (
    <span {...testAttrs(testId)} className={styles.label} title={title}>
      {icon ??
        (tone && <span className={`${styles.dot} ${tones[`epic${tone}`]}`} />)}
      <span className={styles.text}>{children}</span>
    </span>
  );
}
