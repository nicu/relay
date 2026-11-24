import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { GroupTone } from '../../shared/workflow';
import tones from './tones.module.css';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './TimelineTrack.module.css';

const percent = (fraction: number) =>
  `${Math.max(0, Math.min(1, fraction)) * 100}%`;

/**
 * A row's weeks, side by side with a hairline before each: the Gantt's
 * header (with `labels`) and each issue's track (with today and its bar as
 * children). Fills its slot. The weeks sit on a lane as wide as
 * `--timeline-lane-w` (the track's width by default), moved sideways by
 * `--timeline-shift`: set on an ancestor, they zoom and scroll every row
 * at once (`useTimelineViewport`). The header shows only the labels that
 * fit: a label every so many weeks, each at least `--timeline-label-gap`
 * apart, running on over the blank weeks after it.
 */
export function TimelineTrack({
  testId,
  weeks,
  labels,
  today,
  children,
}: {
  testId?: TestId;
  weeks: number;
  /** Over each week's column; none leaves it blank. */
  labels?: readonly (string | undefined)[];
  /** Today's mark, along the track (0–1). */
  today?: number;
  children?: ReactNode;
}) {
  const lane = useRef<HTMLDivElement>(null);
  const every = useLabelStep(lane, weeks, !!labels);
  const target = testId ?? (labels ? 'timeline-header' : 'timeline-track');
  return (
    <div
      {...testAttrs(target)}
      className={labels ? `${styles.track} ${styles.head}` : styles.track}
      data-timeline-track
    >
      <div
        ref={lane}
        className={styles.lane}
        style={{ gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: weeks }, (_, index) => (
          <span key={index} className={styles.week}>
            {index % every === 0 && labels?.[index] && (
              <span
                {...testAttrs(testPart(target, 'label'))}
                className={styles.label}
              >
                {labels[index]}
              </span>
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

/**
 * One issue's bar on a `TimelineTrack`, in its status colour, labelled. An
 * epic's capsule (the Roadmap) shows its `done` share in full colour over
 * the rest faded; `outline` draws only its edge (not started), `hatched`
 * stripes its fill (dates from its issues).
 */
export function TimelineBar({
  testId,
  from,
  to,
  tone,
  label,
  done,
  outline,
  hatched,
  title,
}: {
  testId?: TestId;
  /** Along the track, 0–1. */
  from: number;
  to: number;
  tone: GroupTone;
  label: string;
  /** The share done, 0–1: the rest of the bar faded. */
  done?: number;
  outline?: boolean;
  hatched?: boolean;
  /** What hovering it says. */
  title?: string;
}) {
  const shared = done !== undefined || outline || hatched;
  if (!shared) {
    return (
      <span
        {...testAttrs(testId, 'timeline-bar')}
        className={`${styles.bar} ${tones[tone]}`}
        style={{ left: percent(from), width: percent(to - from) }}
        title={title}
      >
        {label}
      </span>
    );
  }
  return (
    <span
      {...testAttrs(testId, 'timeline-bar')}
      className={`${styles.bar} ${styles.capsule} ${outline ? styles.outline : ''}`}
      style={{ left: percent(from), width: percent(to - from) }}
      title={title}
      data-outline={outline || undefined}
      data-hatched={hatched || undefined}
    >
      {!outline && <span className={`${styles.rest} ${tones[tone]}`} />}
      <span
        className={`${styles.fill} ${tones[tone]} ${hatched ? styles.hatched : ''}`}
        style={{ width: percent(done ?? 1) }}
      />
      <span className={styles.barLabel}>{label}</span>
    </span>
  );
}

/**
 * Where an epic's pace leads on a `TimelineTrack`: a dotted line from today
 * to the projected day, ending in a dot. Past the target (`late`), the gap
 * from the target is striped red, a tick marks the target, and the line
 * and dot turn red.
 */
export function TimelinePace({
  testId,
  from,
  to,
  target,
  late,
}: {
  testId?: TestId;
  /** Today and the projected day, along the track (0–1). */
  from: number;
  to: number;
  /** The target, along the track, when late. */
  target?: number;
  late?: boolean;
}) {
  const tone = late ? styles.late : styles.onPace;
  return (
    <>
      {late && target !== undefined && (
        <>
          <span
            className={styles.lateGap}
            style={{ left: percent(target), width: percent(to - target) }}
            aria-hidden="true"
          />
          <span
            className={styles.tick}
            style={{ left: percent(target) }}
            aria-hidden="true"
          />
        </>
      )}
      <span
        {...testAttrs(testId, 'timeline-pace')}
        data-late={late || undefined}
        className={`${styles.pace} ${tone}`}
        style={{ left: percent(from), width: percent(Math.max(0, to - from)) }}
        aria-hidden="true"
      />
      <span
        className={`${styles.paceDot} ${tone}`}
        style={{ left: percent(to) }}
        aria-hidden="true"
      />
    </>
  );
}

/**
 * A moment on a `TimelineTrack` (when an issue went into progress): a
 * short upright tick across its bar, with what hovering it says.
 */
export function TimelineMark({
  testId,
  at,
  title,
}: {
  testId?: TestId;
  /** Along the track, 0–1. */
  at: number;
  title?: string;
}) {
  return (
    <span
      {...testAttrs(testId, 'timeline-mark')}
      className={styles.mark}
      style={{ left: percent(at) }}
      title={title}
    />
  );
}
