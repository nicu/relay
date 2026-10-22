import type { HeatLaneRow } from '../view/activityShape';
import { Card, HeatAxis, HeatRow, Swatch, Text } from '../primitives';
import styles from './ActivityLanesPresenter.module.css';

interface ActivityLanesPresenterProps {
  title: string;
  /** What a dot is: `a dot per day`. */
  detail: string;
  lanes: HeatLaneRow[];
  axis: (string | null)[];
  onPick: (lane: string, index: number) => void;
}

/**
 * Sources as lanes, one dot per column (reference/heatmap, Grouped): Jira,
 * Git summing its repositories in grey, each repository under it.
 */
export function ActivityLanesPresenter({
  title,
  detail,
  lanes,
  axis,
  onPick,
}: ActivityLanesPresenterProps) {
  return (
    <Card>
      <div className={styles.head}>
        <Text variant="cardTitle" as="h2">
          {title}
        </Text>
        <Text variant="detailFaint">{detail}</Text>
      </div>
      <div className={styles.lanes}>
        {lanes.map((lane) => (
          <div key={lane.id} className={styles.lane}>
            <span className={lane.child ? styles.childName : styles.name}>
              <Swatch tone={lane.tone} />
              <Text variant={lane.child ? 'detailMuted' : 'detail'} truncate>
                {lane.name}
              </Text>
            </span>
            <HeatRow
              cells={lane.cells}
              tone={lane.tone}
              onPick={(index) => onPick(lane.id, index)}
            />
            <span className={styles.count}>
              <Text variant="total">{lane.count}</Text>
            </span>
          </div>
        ))}
        <div className={styles.lane}>
          <span />
          <HeatAxis labels={axis} />
          <span />
        </div>
      </div>
    </Card>
  );
}
