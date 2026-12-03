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
  hatched = false,
}: {
  tone: EpicTone | GroupTone | SourceTone | 'none' | 'track';
  /** A `ProportionBar`'s hatched share, for its legend. */
  hatched?: boolean;
}) {
  return (
    <span
      className={`${styles.swatch} ${tone === 'track' ? styles.track : tones[typeof tone === 'number' ? `epic${tone}` : tone]} ${hatched ? styles.hatched : ''}`}
      aria-hidden="true"
    />
  );
}
