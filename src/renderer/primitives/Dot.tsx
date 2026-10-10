import styles from './Dot.module.css';

export type DotTone = 'sel' | 'ok' | 'turn' | 'bad' | 'rev' | 'info' | 'muted';

/** 6px status dot. Colour follows the "colour means one thing" rule. */
export function Dot({
  tone = 'sel',
  hidden,
}: {
  tone?: DotTone;
  /** Keeps the dot's space but draws nothing (an unread marker that is off). */
  hidden?: boolean;
}) {
  return (
    <span
      className={`${styles.dot} ${hidden ? styles.hidden : styles[tone]}`}
      aria-hidden="true"
    />
  );
}
