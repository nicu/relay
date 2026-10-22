import { SourceRow, Text, type IconName } from '../primitives';
import styles from './DraftEvidencePresenter.module.css';

export interface DraftEvidenceRow {
  /** `Thu 8, 14:32`. */
  when: string;
  /** `commit`, `status move`. */
  kind: string;
  label: string;
  /** `×1`, `×0.5`, `×0`. */
  weight: string;
  /** Where it came from (a commit's repository, branch and short sha), under it. */
  source?: { icon: IconName; text: string }[];
}

/**
 * Why a timesheet draft exists: the signals it was made from (a carried
 * one's, from the day it was carried from) and the weight each got.
 */
export function DraftEvidencePresenter({
  heading,
  rows,
}: {
  heading: string;
  rows: DraftEvidenceRow[];
}) {
  return (
    <section className={styles.evidence} aria-label={heading}>
      <Text variant="detailFaint">{heading}</Text>
      <ul className={styles.rows}>
        {rows.map((row, index) => (
          <li key={index} className={styles.row}>
            <Text variant="age">{row.when}</Text>
            <Text variant="detailMuted">{row.kind}</Text>
            <Text variant="detail" truncate>
              {row.label}
            </Text>
            <Text variant="age">{row.weight}</Text>
            {row.source && (
              <span className={styles.source}>
                <SourceRow items={row.source} />
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
