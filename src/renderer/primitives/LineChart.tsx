import styles from './LineChart.module.css';

/** A point on the chart: x along it, y up it, both 0–1. */
export interface LinePoint {
  x: number;
  y: number;
}

/** `sel`: the measure; `muted`: what it's measured against; `bad`: a limit. */
type ChartTone = 'sel' | 'muted' | 'bad';

export interface ChartLine {
  key: string;
  tone: ChartTone;
  /** `solid`: the record; `dashed`: a reference; `dotted`: a projection. */
  style: 'solid' | 'dashed' | 'dotted';
  points: LinePoint[];
}

export interface ChartMarker {
  key: string;
  /** Along the chart, 0–1. */
  x: number;
  tone: ChartTone;
  /** A dashed marker (a target) against a faded solid one (now). */
  dashed?: boolean;
}

// Drawn on a 1000-unit square stretched to the box; strokes keep their width.
const SIZE = 1000;
/** Room above and below so lines at 0 and 1 aren't cut. */
const PAD = 40;
const px = (x: number) => x * SIZE;
const py = (y: number) => SIZE - PAD - y * (SIZE - 2 * PAD);

/** Lines over time and vertical markers, filling its box's width. */
export function LineChart({
  lines,
  markers = [],
  label,
}: {
  lines: ChartLine[];
  markers?: ChartMarker[];
  label: string;
}) {
  return (
    <svg
      className={styles.chart}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
    >
      {markers.map((marker) => (
        <line
          key={marker.key}
          className={[
            styles.marker,
            styles[marker.tone],
            marker.dashed ? styles.dashedMarker : styles.faded,
          ].join(' ')}
          x1={px(marker.x)}
          x2={px(marker.x)}
          y1={0}
          y2={SIZE}
        />
      ))}
      {lines
        .filter((line) => line.points.length > 1)
        .map((line) => (
          <polyline
            key={line.key}
            className={`${styles.line} ${styles[line.tone]} ${styles[line.style]}`}
            points={line.points
              .map((point) => `${px(point.x)},${py(point.y)}`)
              .join(' ')}
          />
        ))}
    </svg>
  );
}
