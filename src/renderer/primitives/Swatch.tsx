import type { EpicTone } from '../../shared/workflow';
import styles from './Swatch.module.css';

/** 8px rounded square marking an epic's identity colour. */
export function Swatch({ tone }: { tone: EpicTone }) {
  return (
    <span
      className={`${styles.swatch} ${styles[`epic${tone}`]}`}
      aria-hidden="true"
    />
  );
}
