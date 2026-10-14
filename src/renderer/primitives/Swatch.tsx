import type { EpicTone, GroupTone } from '../../shared/workflow';
import styles from './Swatch.module.css';
import tones from './tones.module.css';

/**
 * 8px rounded square: an epic's identity colour (`none`: no epic), or a
 * status colour keying a `ProportionBar` (`track`: its empty part).
 */
export function Swatch({
  tone,
}: {
  tone: EpicTone | GroupTone | 'none' | 'track';
}) {
  return (
    <span
      className={`${styles.swatch} ${tone === 'track' ? styles.track : tones[typeof tone === 'number' ? `epic${tone}` : tone]}`}
      aria-hidden="true"
    />
  );
}
