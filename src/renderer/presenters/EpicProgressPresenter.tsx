import type { GroupTone } from '../../shared/workflow';
import {
  ProportionBar,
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

/** `▬▬▬▬──── 18%  ■ Done 5 pts  ■ Review 3 …`: an epic's progress by status. */
export function EpicProgressPresenter({
  segments,
  percent,
  legend,
  label,
}: {
  segments: ProportionSegment[];
  /** Done's share, as shown (`18%`). */
  percent: string;
  legend: EpicLegendItem[];
  /** The bar's accessible name. */
  label: string;
}) {
  return (
    <div data-testid="epic-progress" className={styles.progress}>
      <span className={styles.bar}>
        <ProportionBar
          testId="epic-progress-bar"
          segments={segments}
          label={label}
        />
      </span>
      <Text testId="epic-progress-label" variant="groupTitle">
        {percent}
      </Text>
      <span className={styles.legend}>
        {legend.map((item) => (
          <span
            data-testid="epic-progress-legend"
            data-key={item.key}
            key={item.key}
            className={styles.item}
          >
            <Swatch tone={item.tone} />
            <Text testId="epic-progress-legend-label" variant="meta">
              {item.label}
            </Text>
          </span>
        ))}
      </span>
    </div>
  );
}
