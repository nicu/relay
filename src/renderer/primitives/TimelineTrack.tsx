import type { ReactNode } from 'react';
import type { GroupTone } from '../../shared/workflow';
import tones from './tones.module.css';
import styles from './TimelineTrack.module.css';

const percent = (fraction: number) =>
  `${Math.max(0, Math.min(1, fraction)) * 100}%`;

/**
 * A row's weeks, side by side with a hairline before each: the Gantt's
 * header (with `labels`) and each issue's track (with today and its bar as
 * children). Fills its slot.
 */
export function TimelineTrack({
  weeks,
  labels,
  today,
  children,
}: {
  weeks: number;
  /** Over each week's column; none leaves it blank. */
  labels?: readonly (string | undefined)[];
  /** Today's mark, along the track (0–1). */
  today?: number;
  children?: ReactNode;
}) {
  return (
    <div
      className={labels ? `${styles.track} ${styles.head}` : styles.track}
      style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: weeks }, (_, index) => (
        <span key={index} className={styles.week}>
          {labels?.[index]}
        </span>
      ))}
      {children}
      {today !== undefined && (
        <span
          className={styles.today}
          style={{ left: percent(today) }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

/** One issue's bar on a `TimelineTrack`, in its status colour, labelled. */
export function TimelineBar({
  from,
  to,
  tone,
  label,
}: {
  /** Along the track, 0–1. */
  from: number;
  to: number;
  tone: GroupTone;
  label: string;
}) {
  return (
    <span
      className={`${styles.bar} ${tones[tone]}`}
      style={{ left: percent(from), width: percent(to - from) }}
    >
      {label}
    </span>
  );
}
