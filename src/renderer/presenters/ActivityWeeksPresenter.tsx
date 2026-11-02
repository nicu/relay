import type { HeatWeeks } from '../view-models/activityHeatmap';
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
    <Card testId="activity-weeks">
      <div className={styles.head}>
        <Text testId="activity-weeks-title" variant="cardTitle" as="h2">
          {title}
        </Text>
        <Text testId="activity-weeks-detail" variant="detailFaint">
          {detail}
        </Text>
      </div>
      <div className={styles.sources}>
        {sources.map((source) => (
          <section
            data-testid="activity-weeks-source"
            data-source-id={source.id}
            key={source.id}
            className={styles.source}
            aria-label={source.name}
          >
            <div className={styles.name}>
              <Swatch tone={source.tone} />
              <Text
                testId="activity-weeks-source-name"
                variant="detail"
                truncate
              >
                {source.name}
              </Text>
              <span className={styles.count}>
                <Text testId="activity-weeks-source-count" variant="total">
                  {source.count}
                </Text>
              </span>
            </div>
            <div className={styles.grid}>
              <div className={styles.row}>
                <span />
                <HeatAxis labels={source.axis} />
              </div>
              {source.rows.map((row, week) => (
                <div
                  data-testid="activity-week"
                  data-week={week}
                  key={week}
                  className={styles.row}
                >
                  <Text testId="activity-week-label" variant="hourLabel">
                    {row.label ?? ''}
                  </Text>
                  <HeatRow
                    testId="activity-week-heat"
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
