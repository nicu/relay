import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { GroupTone } from '../../shared/workflow';
import tones from './tones.module.css';
import styles from './TimelineTrack.module.css';

const percent = (fraction: number) =>
  `${Math.max(0, Math.min(1, fraction)) * 100}%`;

/**
 * A row's weeks, side by side with a hairline before each: the Gantt's
 * header (with `labels`) and each issue's track (with today and its bar as
 * children). Fills its slot. The header shows only the labels that fit: a
 * label every so many weeks, each at least `--timeline-label-gap` apart,
 * running on over the blank weeks after it.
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
  const ref = useRef<HTMLDivElement>(null);
  const every = useLabelStep(ref, weeks, !!labels);
  return (
    <div
      ref={ref}
      className={labels ? `${styles.track} ${styles.head}` : styles.track}
      style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: weeks }, (_, index) => (
        <span key={index} className={styles.week}>
          {index % every === 0 && labels?.[index] && (
            <span className={styles.label}>{labels[index]}</span>
          )}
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

/** How many weeks apart the header's labels go, so each has room. */
function useLabelStep(
  ref: React.RefObject<HTMLDivElement | null>,
  weeks: number,
  labelled: boolean,
) {
  const [every, setEvery] = useState(1);
  useLayoutEffect(() => {
    const track = ref.current;
    if (!labelled || !track || weeks === 0) return;
    const measure = () => {
      const gap =
        parseFloat(
          getComputedStyle(track).getPropertyValue('--timeline-label-gap'),
        ) || 0;
      const week = track.clientWidth / weeks;
      setEvery(week > 0 ? Math.max(1, Math.ceil(gap / week)) : weeks);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    return () => observer.disconnect();
  }, [ref, weeks, labelled]);
  return every;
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
