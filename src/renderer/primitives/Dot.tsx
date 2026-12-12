import type { EpicTone } from '../../shared/workflow';
import styles from './Dot.module.css';
import tones from './tones.module.css';

export type DotTone = 'sel' | 'ok' | 'turn' | 'bad' | 'rev' | 'info' | 'muted';

/**
 * A small dot: a status tone (colour follows the "colour means one thing"
 * rule), or an epic's identity colour (its number).
 */
export function Dot({
  tone = 'sel',
  size = 'status',
  hidden,
}: {
  tone?: DotTone | EpicTone;
  /**
   * `status`: a small live dot (Synced, unread). `swatch`: an epic's mark
   * leading its chip, a property mark's size (`--mark-dot`), as the
   * priority dot beside it.
   */
  size?: 'status' | 'swatch';
  /** Keeps the dot's space but draws nothing (an unread marker that is off). */
  hidden?: boolean;
}) {
  return (
    <span
      className={`${styles.dot} ${size === 'swatch' ? styles.swatch : ''} ${hidden ? styles.hidden : tones[typeof tone === 'number' ? `epic${tone}` : tone]}`}
      aria-hidden="true"
    />
  );
}
