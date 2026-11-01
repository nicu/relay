import {
  Card,
  ChartKey,
  LineChart,
  Text,
  type ChartBand,
  type ChartLine,
  type ChartMarker,
  type ChartRegion,
  type ChartStop,
  type ChartTone,
} from '../primitives';
import styles from './EpicBurnupPresenter.module.css';

export interface BurnupLegendItem {
  key: string;
  /** Its line's colour and dash, as the chart draws it. */
  tone: ChartTone;
  line: ChartLine['style'];
  label: string;
  /** Its figure now (`9 pts`), after the label. */
  value?: string;
}

/**
 * An epic's burn-up: `Progress` and its sums, done against scope by week
 * with today and the target marked, done filled under, the pace's range
 * ahead, past the target hatched, and each week's figures on hover; then
 * the legend with today's figures and where the pace lands.
 */
export function EpicBurnupPresenter({
  summary,
  lines,
  markers,
  bands,
  regions,
  stops,
  legend,
  pace,
  paceDetail,
  label,
}: {
  /** `27 pts scope · 9 done · 5 in progress`. */
  summary: string;
  lines: ChartLine[];
  markers: ChartMarker[];
  bands: ChartBand[];
  regions: ChartRegion[];
  stops: ChartStop[];
  legend: BurnupLegendItem[];
  /** `At this pace: 24 Nov`. */
  pace?: string;
  /** What it rests on, on hover: `Based on 4 issues done in the last 4 weeks, 7 left`. */
  paceDetail?: string;
  /** The chart's accessible name. */
  label: string;
}) {
  return (
    <Card testId="epic-burnup">
      <div className={styles.head}>
        <Text testId="epic-burnup-title" variant="groupTitle">
          Progress
        </Text>
        <Text testId="epic-burnup-summary" variant="meta">
          {summary}
        </Text>
      </div>
      <LineChart
        testId="epic-burnup-chart"
        lines={lines}
        markers={markers}
        bands={bands}
        regions={regions}
        stops={stops}
        label={label}
      />
      <div className={styles.foot}>
        {legend.map((item) => (
          <span
            data-testid="epic-burnup-legend"
            data-key={item.key}
            key={item.key}
            className={styles.item}
          >
            <ChartKey tone={item.tone} style={item.line} />
            <Text testId="epic-burnup-legend-label" variant="meta">
              {item.label}
            </Text>
            {item.value && (
              <Text testId="epic-burnup-legend-value" variant="mono">
                {item.value}
              </Text>
            )}
          </span>
        ))}
        {pace && (
          <span
            data-testid="epic-burnup-pace"
            className={styles.pace}
            title={paceDetail}
          >
            <Text variant="meta">{pace}</Text>
          </span>
        )}
      </div>
    </Card>
  );
}
