import type { SourceTone } from '../../shared/activity';
import styles from './HeatRow.module.css';

export interface HeatCell {
  /** 0 (nothing) to 4 (the busiest). */
  level: number;
  /** What's in it, for the tooltip and screen readers. */
  label: string;
  selected?: boolean;
  /** Quieter: a weekend with nothing on it, a day still to come. */
  muted?: boolean;
  /** Picks on click even when empty (a day); by default only a dot with something in it. */
  pickable?: boolean;
}

/**
 * One row of an activity heatmap (reference/heatmap): a dot per bucket in
 * its source's hue, brighter with more in it, as large as the room allows
 * (between the dot tokens); `square` for a calendar's days; `strip`: small
 * fixed dots (a draft's day by source). A dot with something in it (or `pickable`) picks on click.
 */
export function HeatRow({
  cells,
  tone,
  square,
  strip,
  onPick,
}: {
  cells: readonly HeatCell[];
  tone: SourceTone;
  square?: boolean;
  strip?: boolean;
  onPick?: (index: number) => void;
}) {
  return (
    <div
      className={`${styles.row} ${styles[tone]} ${square ? styles.square : ''} ${strip ? styles.strip : ''}`}
      style={{ ['--heat-cols' as string]: cells.length }}
    >
      {cells.map((cell, index) =>
        (cell.pickable ?? cell.level > 0) && onPick ? (
          <button
            key={index}
            type="button"
            tabIndex={-1}
            className={`${styles.dot} ${cell.level > 0 ? styles[`l${cell.level}`] : ''} ${cell.muted ? styles.muted : ''} ${cell.selected ? styles.selected : ''}`}
            title={cell.label}
            aria-label={cell.label}
            aria-pressed={cell.selected ?? false}
            onClick={() => onPick(index)}
          />
        ) : (
          <span
            key={index}
            className={`${styles.dot} ${cell.level > 0 ? styles[`l${cell.level}`] : ''} ${cell.muted ? styles.muted : ''}`}
            title={cell.level > 0 ? cell.label : undefined}
          />
        ),
      )}
    </div>
  );
}

/**
 * Labels under a heatmap's columns, in its grid: a label where given, the
 * others empty (hours every other column, days every few).
 */
export function HeatAxis({
  labels,
  strip,
}: {
  labels: readonly (string | null)[];
  /** Under a `strip` row. */
  strip?: boolean;
}) {
  return (
    <div
      className={`${styles.axis} ${strip ? styles.strip : ''}`}
      style={{ ['--heat-cols' as string]: labels.length }}
      aria-hidden="true"
    >
      {labels.map((label, index) => (
        <span key={index}>{label}</span>
      ))}
    </div>
  );
}
