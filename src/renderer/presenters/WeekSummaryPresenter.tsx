import {
  Button,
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

/** The timesheet drafts in view: how many, what accepting them would make, and what to do. */
export interface SummaryDrafts {
  /** `12 drafts · 46h → 128h 30m of 176h if accepted`. */
  text: string;
  /** Set when what they were made from changed since: why. */
  stale?: string;
  /** `Accept 3 Selected`, or `Accept All 12 in Week of Nov 9`. */
  acceptLabel: string;
  /** `Discard 2 Selected Drafts`, or `Discard All 10 Drafts in …`. */
  discardLabel: string;
  acceptShortcut?: string;
  discardShortcut?: string;
  onAccept: () => void;
  onDiscard: () => void;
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

/** Logged time against the target, split by epic, and the drafts in view. */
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
      <Text testId="week-summary-heading" variant="heading" as="h2">
        {heading}
      </Text>
      <span className={styles.total}>
        <Text testId="week-summary-logged" variant="page">
          {logged}
        </Text>
        <Text testId="week-summary-target" variant="meta">
          of {target}
        </Text>
      </span>
      <ProportionBar
        testId="week-summary-bar"
        segments={segments}
        label="Logged time by epic"
      />
      {drafts && (
        <div className={styles.drafts}>
          <Text testId="week-summary-drafts-text" variant="meta">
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
          <span className={styles.draftActions}>
            <Button
              testId="week-summary-accept-all"
              variant="primary"
              shortcut={drafts.acceptShortcut}
              onClick={drafts.onAccept}
            >
              {drafts.acceptLabel}
            </Button>
            <Button
              testId="week-summary-discard-all"
              shortcut={drafts.discardShortcut}
              onClick={drafts.onDiscard}
            >
              {drafts.discardLabel}
            </Button>
          </span>
        </div>
      )}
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
              <Text testId="week-summary-row-name" variant="detail" truncate>
                {row.name}
              </Text>
              <span className={styles.time}>
                <Text testId="week-summary-row-time" variant="total">
                  {row.time}
                </Text>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
