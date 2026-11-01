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
    <div data-testid="answer-times" className={styles.times}>
      <div className={styles.head}>
        <Text testId="answer-times-figure" variant="figure">
          {figure}
        </Text>
        <Text testId="answer-times-note" variant="figureNote">
          {note}
        </Text>
      </div>
      <Histogram
        testId="answer-times-chart"
        bins={bins}
        markers={markers}
        marked={marked}
        axis={axis}
        label={label}
      />
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div
            data-testid="answer-times-row"
            data-label={row.label}
            key={row.label}
            className={styles.row}
          >
            <dt>
              <Text testId="answer-times-row-label" variant="meta">
                {row.label}
              </Text>
            </dt>
            <dd>
              <Text testId="answer-times-row-value" variant="mono">
                {row.value}
              </Text>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
