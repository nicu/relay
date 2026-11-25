import {
  Note,
  ProportionBar,
  Swatch,
  Text,
  type ProportionSegment,
} from '../primitives';
import type { EpicTone } from '../../shared/workflow';
import styles from './WeekSummaryPresenter.module.css';

export interface SummaryRow {
  key: string;
  name: string;
  tone: EpicTone | 'none';
  time: string;
}

/** The timesheet drafts in view: how many, and what accepting them would make (Accept and Discard are the Drafts menu's). */
export interface SummaryDrafts {
  /** `12 drafts · 46h → 128h 30m of 176h if accepted`. */
  text: string;
  /** Set when what they were made from changed since: why. */
  stale?: string;
  onRegenerate: () => void;
}

interface WeekSummaryPresenterProps {
  heading: string;
  logged: string;
  target: string;
  segments: ProportionSegment[];
  rows: SummaryRow[];
  drafts?: SummaryDrafts;
}

/**
 * The Timesheet's strip, under its header: logged time against the target,
 * split by epic, and the drafts in view (the header's Drafts menu accepts
 * or discards them).
 */
export function WeekSummaryPresenter({
  heading,
  logged,
  target,
  segments,
  rows,
  drafts,
}: WeekSummaryPresenterProps) {
  return (
    <section
      data-testid="week-summary"
      className={styles.summary}
      aria-label={heading}
    >
      <span className={styles.total}>
        <Text testId="week-summary-logged" variant="total">
          {logged}
        </Text>
        <Text testId="week-summary-target" variant="meta">
          of {target}
        </Text>
      </span>
      <span className={styles.bar}>
        <ProportionBar
          testId="week-summary-bar"
          segments={segments}
          label="Logged time by epic"
        />
      </span>
      {rows.length === 0 ? (
        <Text testId="week-summary-empty" variant="meta">
          Nothing logged yet.
        </Text>
      ) : (
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li
              data-testid="week-summary-row"
              data-row-key={row.key}
              key={row.key}
              className={styles.row}
            >
              <Swatch tone={row.tone} />
              <Text testId="week-summary-row-name" variant="meta" truncate>
                {row.name}
              </Text>
              <Text testId="week-summary-row-time" variant="meta">
                {row.time}
              </Text>
            </li>
          ))}
        </ul>
      )}
      {drafts && (
        <span className={styles.drafts}>
          <Text testId="week-summary-drafts-text" variant="meta" truncate>
            {drafts.text}
          </Text>
          {drafts.stale && (
            <Note
              testId="week-summary-drafts-stale"
              icon="warning"
              action={{ label: 'Regenerate', onClick: drafts.onRegenerate }}
            >
              {drafts.stale}
            </Note>
          )}
        </span>
      )}
    </section>
  );
}
