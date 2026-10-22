import type { SourceTone } from '../../shared/activity';
import type { EpicTone, GroupTone } from '../../shared/workflow';
import styles from './Swatch.module.css';
import tones from './tones.module.css';

/**
 * 8px rounded square: an epic's identity colour (`none`: no epic), a
 * status colour keying a `ProportionBar` (`track`: its empty part), or an
 * Activity source's hue.
 */
export function Swatch({
  tone,
}: {
  tone: EpicTone | GroupTone | SourceTone | 'none' | 'track';
}) {
  return (
    <span
      className={`${styles.swatch} ${tone === 'track' ? styles.track : tones[typeof tone === 'number' ? `epic${tone}` : tone]}`}
      aria-hidden="true"
    />
  );
}
