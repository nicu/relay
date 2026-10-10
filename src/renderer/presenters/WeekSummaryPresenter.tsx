import {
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

interface WeekSummaryPresenterProps {
  heading: string;
  logged: string;
  target: string;
  segments: ProportionSegment[];
  rows: SummaryRow[];
}

/** Logged time against the target, split by epic. */
export function WeekSummaryPresenter({
  heading,
  logged,
  target,
  segments,
  rows,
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
