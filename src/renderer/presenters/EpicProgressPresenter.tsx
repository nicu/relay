import type { GroupTone } from '../../shared/workflow';
import {
  ProportionBar,
  Skeleton,
  Swatch,
  Text,
  type ProportionSegment,
} from '../primitives';
import styles from './EpicProgressPresenter.module.css';

export interface EpicLegendItem {
  key: string;
  /** `track`: the bar's empty part (to do). */
  tone: GroupTone | 'track';
  /** `Done 5 pts`, `Review 3`. */
  label: string;
}

/**
 * `▬▬▬▬──── 18%  ■ Done 5 pts  ■ Review 3 …`: an epic's progress by status.
 * `pending`: its issues aren't fetched yet, so an empty track and
 * placeholders for the figure and the legend.
 */
export function EpicProgressPresenter({
  segments,
  percent,
  legend,
  label,
  pending,
}: {
  segments: ProportionSegment[];
  /** Done's share, as shown (`18%`). */
  percent: string;
  legend: EpicLegendItem[];
  /** The bar's accessible name. */
  label: string;
  pending?: boolean;
}) {
  if (pending) {
    return (
      <div className={styles.progress}>
        <span className={styles.bar}>
          <ProportionBar segments={[]} label={label} />
        </span>
        <Skeleton width={0.03} />
        <Skeleton width={0.2} />
      </div>
    );
  }
  return (
    <div className={styles.progress}>
      <span className={styles.bar}>
        <ProportionBar segments={segments} label={label} />
      </span>
      <Text variant="groupTitle">{percent}</Text>
      <span className={styles.legend}>
        {legend.map((item) => (
          <span key={item.key} className={styles.item}>
            <Swatch tone={item.tone} />
            <Text variant="meta">{item.label}</Text>
          </span>
        ))}
      </span>
    </div>
  );
}
