import type { EpicTone, GroupTone } from '../../shared/workflow';
import { testAttrs, type TestId } from './testId';
import styles from './ProportionBar.module.css';
import tones from './tones.module.css';

export interface ProportionSegment {
  key: string;
  /** An epic's identity colour, or a status colour. */
  tone: EpicTone | GroupTone | 'none';
  /** Share of the whole bar, 0–1. */
  fraction: number;
}

/**
 * A thin bar split into coloured shares: logged time by epic, an epic's
 * progress by status. What the segments leave is the empty track.
 */
export function ProportionBar({
  testId,
  segments,
  label,
}: {
  testId?: TestId;
  segments: ProportionSegment[];
  label: string;
}) {
  return (
    <div
      {...testAttrs(testId, 'proportion-bar')}
      className={styles.bar}
      role="img"
      aria-label={label}
    >
      {segments.map((segment) => (
        <span
          key={segment.key}
          className={
            tones[
              typeof segment.tone === 'number'
                ? `epic${segment.tone}`
                : segment.tone
            ]
          }
          style={{
            width: `${Math.max(0, Math.min(1, segment.fraction)) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
