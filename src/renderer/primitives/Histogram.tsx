import { Text } from './Text';
import { testAttrs, type TestId } from './testId';
import styles from './Histogram.module.css';

export interface HistogramMarker {
  key: string;
  /** Along the axis, 0–1. */
  x: number;
  /** Over its line: `p50`. */
  label: string;
}

/**
 * How values spread: a bar per bin, as tall as its share of the busiest,
 * the accent's colour; lines with labels (percentiles) over it, and one
 * bin dotted (where the latest landed). Labels under its start, middle and
 * end.
 */
export function Histogram({
  testId,
  bins,
  markers = [],
  marked,
  axis,
  label,
}: {
  testId?: TestId;
  bins: readonly number[];
  markers?: HistogramMarker[];
  /** The bin to dot. */
  marked?: number;
  /** Under the start, middle and end: `0 s`, `15 s`, `30 s+`. */
  axis: [string, string, string];
  label: string;
}) {
  const top = Math.max(1, ...bins);
  return (
    <figure
      {...testAttrs(testId, 'histogram')}
      className={styles.figure}
      aria-label={label}
    >
      <div className={styles.plot}>
        {bins.map((count, index) => (
          <span key={index} className={styles.slot}>
            <span
              className={`${styles.bar} ${count === 0 ? styles.empty : ''} ${index === marked ? styles.marked : ''}`}
              style={{ height: `${(count / top) * 100}%` }}
            >
              {index === marked && <span className={styles.dot} />}
            </span>
          </span>
        ))}
        {markers.map((marker) => (
          <span
            key={marker.key}
            className={styles.marker}
            style={{ left: `${marker.x * 100}%` }}
          >
            <Text variant="total">{marker.label}</Text>
          </span>
        ))}
      </div>
      <div className={styles.axis} aria-hidden="true">
        {axis.map((text, index) => (
          <Text key={index} variant="total">
            {text}
          </Text>
        ))}
      </div>
    </figure>
  );
}
