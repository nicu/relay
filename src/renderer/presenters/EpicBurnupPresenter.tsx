import type { GroupTone } from '../../shared/workflow';
import {
  Card,
  LineChart,
  Swatch,
  Text,
  type ChartLine,
  type ChartMarker,
} from '../primitives';
import styles from './EpicBurnupPresenter.module.css';

export interface BurnupLegendItem {
  key: string;
  tone: GroupTone;
  label: string;
}

/**
 * An epic's burn-up: `Progress` and its sums, done against scope by week
 * with today and the target marked, then the legend and where the pace
 * lands.
 */
export function EpicBurnupPresenter({
  summary,
  lines,
  markers,
  legend,
  pace,
  paceDetail,
  label,
}: {
  /** `27 pts scope · 9 done · 5 in progress`. */
  summary: string;
  lines: ChartLine[];
  markers: ChartMarker[];
  legend: BurnupLegendItem[];
  /** `At this pace: 24 Nov`. */
  pace?: string;
  /** What it rests on, on hover: `Based on 4 issues done in the last 4 weeks, 7 left`. */
  paceDetail?: string;
  /** The chart's accessible name. */
  label: string;
}) {
  return (
    <Card>
      <div className={styles.head}>
        <Text variant="groupTitle">Progress</Text>
        <Text variant="meta">{summary}</Text>
      </div>
      <LineChart lines={lines} markers={markers} label={label} />
      <div className={styles.foot}>
        {legend.map((item) => (
          <span key={item.key} className={styles.item}>
            <Swatch tone={item.tone} />
            <Text variant="meta">{item.label}</Text>
          </span>
        ))}
        {pace && (
          <span className={styles.pace} title={paceDetail}>
            <Text variant="meta">{pace}</Text>
          </span>
        )}
      </div>
    </Card>
  );
}
