import {
  HeatAxis,
  HeatRow,
  Icon,
  InsetCard,
  SourceIcon,
  StrengthMark,
  Text,
  type HeatCell,
  type IconName,
} from '../primitives';
import type { SourceTone } from '../../shared/activity';
import styles from './DraftSummaryPresenter.module.css';

/**
 * A timesheet draft at a glance, over its signals menu
 * (reference/why-draft/new): `Draft · 4h · Tue 13 Oct` and its strength,
 * then when its signals came: a row of half hours per source, the hours
 * under them, and how long they ran when more than a moment.
 */
export function DraftSummaryPresenter({
  meta,
  strength,
  from,
  lanes,
  axis,
  active,
}: {
  /** `· 4h · Tue 13 Oct`. */
  meta: string;
  strength: { level: 1 | 2 | 3; label: string };
  /** A carried draft's: the day its signals are from (`Thu 25 Jun`). */
  from?: string;
  lanes: {
    name: string;
    icon: IconName;
    tone: SourceTone;
    cells: HeatCell[];
  }[];
  axis: (string | null)[];
  /** `Active 10:13 – 15:04 · 4h 51m`, when the signals span some time. */
  active?: string;
}) {
  return (
    <InsetCard label="Draft">
      <div className={styles.head}>
        <Icon name="pencil" size="xs" />
        <Text variant="groupTitle">Draft</Text>
        <span className={styles.grow}>
          <Text variant="detailMuted" truncate>
            {meta}
          </Text>
        </span>
        <StrengthMark {...strength} />
      </div>
      <div className={styles.lanes}>
        {from && <Text variant="count">Signals from {from}</Text>}
        <div className={styles.grid}>
          {lanes.map((lane) => (
            <div key={lane.name} className={styles.row}>
              <span className={styles.name}>
                <SourceIcon name={lane.icon} tone={lane.tone} size="xs" />
                <Text variant="blockTitle" truncate>
                  {lane.name}
                </Text>
              </span>
              <HeatRow cells={lane.cells} tone={lane.tone} strip />
            </div>
          ))}
          <div className={styles.row}>
            <span />
            <HeatAxis labels={axis} strip />
          </div>
        </div>
        {active && <Text variant="count">{active}</Text>}
      </div>
    </InsetCard>
  );
}
