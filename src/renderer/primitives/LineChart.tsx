import { useState, type PointerEvent } from 'react';
import { Text } from './Text';
import { testAttrs, type TestId } from './testId';
import styles from './LineChart.module.css';

/** A point on the chart: x along it, y up it, both 0–1. */
export interface LinePoint {
  x: number;
  y: number;
}

/**
 * `sel`: the measure; `muted`: what it's measured against; `bad`: a limit;
 * `rev`: a second measure beside the first (a status reached).
 */
export type ChartTone = 'sel' | 'muted' | 'bad' | 'rev';

export interface ChartLine {
  key: string;
  tone: ChartTone;
  /** `solid`: the record; `dashed`: a reference; `dotted`: a projection. */
  style: 'solid' | 'dashed' | 'dotted';
  points: LinePoint[];
  /** Filled faintly down to the bottom (the record: done). */
  area?: boolean;
}

/** A closed shape filled faintly: a range (where the pace may land). */
export interface ChartBand {
  key: string;
  tone: ChartTone;
  points: LinePoint[];
}

/** A stretch along the chart, hatched: past a limit (the target). */
export interface ChartRegion {
  key: string;
  /** Along the chart, 0–1. */
  from: number;
  to: number;
  tone: ChartTone;
}

/** A place hover reads: its title and values, and dots on its lines. */
export interface ChartStop {
  key: string;
  x: number;
  /** `Week of 3 Nov`. */
  title: string;
  rows: { label: string; value: string; tone: ChartTone }[];
  /** Where its lines are (0–1 up), dotted on hover. */
  dots: { y: number; tone: ChartTone }[];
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

/**
 * A line's sample for a legend: its colour and dash, as the chart draws
 * it (solid done, dashed scope or target, dotted pace).
 */
export function ChartKey({
  tone,
  style,
}: {
  tone: ChartTone;
  style: ChartLine['style'];
}) {
  return (
    <svg className={styles.legendKey} viewBox="0 0 16 4" aria-hidden="true">
      <line
        className={`${styles.line} ${styles[tone]} ${styles[style]}`}
        x1={1}
        x2={15}
        y1={2}
        y2={2}
      />
    </svg>
  );
}

const percent = (fraction: number) => `${fraction * 100}%`;
const points = (list: LinePoint[]) =>
  list.map((point) => `${px(point.x)},${py(point.y)}`).join(' ');

/**
 * Lines over time and vertical markers, filling its box's width; areas and
 * bands filled faintly under them, regions hatched, and on hover the
 * nearest stop's values in a tip, a guide and dots on its lines.
 */
export function LineChart({
  testId,
  lines,
  markers = [],
  bands = [],
  regions = [],
  stops = [],
  label,
}: {
  testId?: TestId;
  lines: ChartLine[];
  markers?: ChartMarker[];
  bands?: ChartBand[];
  regions?: ChartRegion[];
  stops?: ChartStop[];
  label: string;
}) {
  const [hovered, setHovered] = useState<ChartStop>();
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (stops.length === 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const at = (event.clientX - box.left) / box.width;
    setHovered(
      stops.reduce((best, stop) =>
        Math.abs(stop.x - at) < Math.abs(best.x - at) ? stop : best,
      ),
    );
  };
  return (
    <div
      {...testAttrs(testId, 'line-chart')}
      className={styles.frame}
      onPointerMove={onPointerMove}
      onPointerLeave={() => setHovered(undefined)}
    >
      {regions.map((region) => (
        <div
          key={region.key}
          className={`${styles.region} ${styles[region.tone]}`}
          style={{
            left: percent(region.from),
            width: percent(Math.max(0, region.to - region.from)),
          }}
        />
      ))}
      <svg
        className={styles.chart}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
      >
        {bands
          .filter((band) => band.points.length > 2)
          .map((band) => (
            <polygon
              key={band.key}
              className={`${styles.band} ${styles[band.tone]}`}
              points={points(band.points)}
            />
          ))}
        {lines
          .filter((line) => line.area && line.points.length > 1)
          .map((line) => (
            <polygon
              key={`${line.key}-area`}
              className={`${styles.area} ${styles[line.tone]}`}
              points={[
                `${px(line.points[0].x)},${py(0)}`,
                points(line.points),
                `${px(line.points[line.points.length - 1].x)},${py(0)}`,
              ].join(' ')}
            />
          ))}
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
              points={points(line.points)}
            />
          ))}
      </svg>
      {hovered && (
        <>
          <div className={styles.guide} style={{ left: percent(hovered.x) }} />
          {hovered.dots.map((dot, index) => (
            <span
              key={index}
              className={`${styles.dot} ${styles[dot.tone]}`}
              style={{
                left: percent(hovered.x),
                top: percent(py(dot.y) / SIZE),
              }}
            />
          ))}
          {/* Beside the guide, on the side with room. */}
          <div
            className={`${styles.tip} ${hovered.x > 0.6 ? styles.tipLeft : ''}`}
            style={{ left: percent(hovered.x) }}
          >
            <Text variant="meta">{hovered.title}</Text>
            {hovered.rows.map((row) => (
              <span key={row.label} className={styles.tipRow}>
                <span className={`${styles.key} ${styles[row.tone]}`} />
                <Text variant="meta">{row.label}</Text>
                <Text variant="mono">{row.value}</Text>
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
