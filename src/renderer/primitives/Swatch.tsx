import type { EpicTone } from '../../shared/workflow';
import styles from './Swatch.module.css';

/** 8px rounded square marking an epic's identity colour (`none`: no epic). */
export function Swatch({ tone }: { tone: EpicTone | 'none' }) {
  return (
    <span
      className={`${styles.swatch} ${styles[tone === 'none' ? 'none' : `epic${tone}`]}`}
      aria-hidden="true"
    />
  );
}
