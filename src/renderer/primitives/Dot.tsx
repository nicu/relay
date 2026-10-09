import styles from './Dot.module.css';

export type DotTone = 'sel' | 'ok' | 'turn' | 'bad' | 'rev' | 'info' | 'muted';

/** 6px status dot. Colour follows the "colour means one thing" rule. */
export function Dot({ tone = 'sel' }: { tone?: DotTone }) {
  return (
    <span className={`${styles.dot} ${styles[tone]}`} aria-hidden="true" />
  );
}
