import {
  ProportionBar,
  RailField,
  RailSection,
  Swatch,
  Text,
} from '../primitives';
import type { TimeTotalsView } from '../view-models/timeTotals';
import styles from './TimeTotalsPresenter.module.css';

/**
 * A span's time in the Timesheet's side panel (`Week of Oct 26`, `October
 * 2026`): what's logged, large; the bar by epic, drafts striped, against
 * the hours owed, its legend right under it; the working days (a month's);
 * then where the time went, by epic.
 */
export function TimeTotalsPresenter({
  span,
  title,
  view,
}: {
  /** What it counts, for its test id: `month`, `range`. */
  span: string;
  title: string;
  view: TimeTotalsView;
}) {
  return (
    <RailSection
      testId={{ id: 'time-totals', 'data-span': span }}
      title={title}
    >
      <div className={styles.totals}>
        <span className={styles.figure}>
          <Text testId="time-totals-logged" variant="figure">
            {view.figure}
          </Text>
          <Text testId="time-totals-note" variant="detailMuted">
            {view.note}
          </Text>
        </span>
        <ProportionBar
          testId="time-totals-bar"
          segments={view.segments}
          label={view.label}
        />
        <span className={styles.legend}>
          <span className={styles.key}>
            <Swatch tone="none" />
            <Text testId="time-totals-legend-logged" variant="meta">
              {view.legend.logged}
            </Text>
          </span>
          {view.legend.drafts && (
            <span className={styles.key}>
              <Swatch tone="none" hatched />
              <Text testId="time-totals-legend-drafts" variant="meta">
                {view.legend.drafts}
              </Text>
            </span>
          )}
          {view.legend.rest && (
            <Text testId="time-totals-legend-rest" variant="meta">
              {view.legend.rest}
            </Text>
          )}
        </span>
        {view.workdays && (
          <RailField testId="time-totals-workdays" label="Working days">
            {view.workdays}
          </RailField>
        )}
        {view.epics.length > 0 && (
          <ul className={styles.epics} aria-label="By epic">
            {view.epics.map((epic) => (
              <li
                data-testid="time-totals-epic"
                data-epic={epic.key}
                key={epic.key}
                className={styles.epic}
              >
                <Swatch tone={epic.tone} />
                <span className={styles.name}>
                  <Text
                    testId="time-totals-epic-name"
                    variant="detail"
                    truncate
                  >
                    {epic.name}
                  </Text>
                </span>
                <Text testId="time-totals-epic-logged" variant="mono">
                  {epic.logged}
                </Text>
                {epic.drafted && (
                  <Text testId="time-totals-epic-drafted" variant="detailFaint">
                    {epic.drafted}
                  </Text>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </RailSection>
  );
}
