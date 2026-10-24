import { Histogram, Text, type HistogramMarker } from '../primitives';
import styles from './AnswerTimesPresenter.module.css';

/**
 * How long the model takes to answer (Settings › Model): the median as a
 * figure, how answers spread with p50 and p95 marked and the latest
 * dotted, then the figures by name.
 */
export function AnswerTimesPresenter({
  figure,
  note,
  bins,
  markers,
  marked,
  axis,
  rows,
  label,
}: {
  /** `6.4 s`. */
  figure: string;
  /** `median answer · 38 answers`. */
  note: string;
  bins: number[];
  markers: HistogramMarker[];
  marked?: number;
  axis: [string, string, string];
  /** `p95  12.1 s`, `First words  1.2 s`, `Latest  5.8 s`. */
  rows: { label: string; value: string }[];
  /** The chart's accessible name. */
  label: string;
}) {
  return (
    <div className={styles.times}>
      <div className={styles.head}>
        <Text variant="figure">{figure}</Text>
        <Text variant="figureNote">{note}</Text>
      </div>
      <Histogram
        bins={bins}
        markers={markers}
        marked={marked}
        axis={axis}
        label={label}
      />
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div key={row.label} className={styles.row}>
            <dt>
              <Text variant="meta">{row.label}</Text>
            </dt>
            <dd>
              <Text variant="mono">{row.value}</Text>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
