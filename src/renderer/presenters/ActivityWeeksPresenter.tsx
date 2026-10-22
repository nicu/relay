import type { HeatWeeks } from '../view/activityShape';
import { Card, HeatAxis, HeatRow, Swatch, Text } from '../primitives';
import styles from './ActivityWeeksPresenter.module.css';

interface ActivityWeeksPresenterProps {
  title: string;
  detail: string;
  sources: HeatWeeks[];
  /** A day: its week (row) and its place in that week (column). */
  onPick: (week: number, day: number) => void;
}

/**
 * Per source, a calendar of the weeks: a row per week, its days left to
 * right (reference/heatmap's Other scales, turned as a calendar reads);
 * side by side as the width allows. A click picks a day.
 */
export function ActivityWeeksPresenter({
  title,
  detail,
  sources,
  onPick,
}: ActivityWeeksPresenterProps) {
  return (
    <Card>
      <div className={styles.head}>
        <Text variant="cardTitle" as="h2">
          {title}
        </Text>
        <Text variant="detailFaint">{detail}</Text>
      </div>
      <div className={styles.sources}>
        {sources.map((source) => (
          <section
            key={source.id}
            className={styles.source}
            aria-label={source.name}
          >
            <div className={styles.name}>
              <Swatch tone={source.tone} />
              <Text variant="detail" truncate>
                {source.name}
              </Text>
              <span className={styles.count}>
                <Text variant="total">{source.count}</Text>
              </span>
            </div>
            <div className={styles.grid}>
              <div className={styles.row}>
                <span />
                <HeatAxis labels={source.axis} />
              </div>
              {source.rows.map((row, week) => (
                <div key={week} className={styles.row}>
                  <Text variant="hourLabel">{row.label ?? ''}</Text>
                  <HeatRow
                    square
                    cells={row.cells}
                    tone={source.tone}
                    onPick={(day) => onPick(week, day)}
                  />
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Card>
  );
}
