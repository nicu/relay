import type { EpicTone } from '../../shared/workflow';
import styles from './ProportionBar.module.css';

export interface ProportionSegment {
  key: string;
  tone: EpicTone | 'none';
  /** Share of the whole bar, 0–1. */
  fraction: number;
}

/** A thin bar split into epic-coloured shares (logged time by epic). */
export function ProportionBar({
  segments,
  label,
}: {
  segments: ProportionSegment[];
  label: string;
}) {
  return (
    <div className={styles.bar} role="img" aria-label={label}>
      {segments.map((segment) => (
        <span
          key={segment.key}
          className={
            styles[segment.tone === 'none' ? 'none' : `epic${segment.tone}`]
          }
          style={{
            width: `${Math.max(0, Math.min(1, segment.fraction)) * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
