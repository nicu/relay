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
    <section className={styles.summary} aria-label={heading}>
      <Text variant="heading" as="h2">
        {heading}
      </Text>
      <span className={styles.total}>
        <Text variant="page">{logged}</Text>
        <Text variant="meta">of {target}</Text>
      </span>
      <ProportionBar segments={segments} label="Logged time by epic" />
      {drafts && (
        <div className={styles.drafts}>
          <Text variant="meta">{drafts.text}</Text>
          {drafts.stale && (
            <Note
              icon="warning"
              action={{ label: 'Regenerate', onClick: drafts.onRegenerate }}
            >
              {drafts.stale}
            </Note>
          )}
          <span className={styles.draftActions}>
            <Button
              variant="primary"
              shortcut={drafts.acceptShortcut}
              onClick={drafts.onAccept}
            >
              Accept All
            </Button>
            <Button
              shortcut={drafts.discardShortcut}
              onClick={drafts.onDiscard}
            >
              Discard All
            </Button>
          </span>
        </div>
      )}
      {rows.length === 0 ? (
        <Text variant="meta">Nothing logged yet.</Text>
      ) : (
        <ul className={styles.rows}>
          {rows.map((row) => (
            <li key={row.key} className={styles.row}>
              <Swatch tone={row.tone} />
              <Text variant="detail" truncate>
                {row.name}
              </Text>
              <span className={styles.time}>
                <Text variant="total">{row.time}</Text>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
