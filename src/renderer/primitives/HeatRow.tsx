import { useState } from 'react';
import type { SourceTone } from '../../shared/activity';
import { Text } from './Text';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './HeatRow.module.css';

export interface HeatCell {
  /** 0 (nothing) to 4 (the busiest). */
  level: number;
  /**
   * What's in it, for the tip and screen readers: `Tue 21 Oct · 6
   * commits`, the part after ` · ` the tip's figure.
   */
  label: string;
  /** The busiest of its row's set (a source's): ringed. */
  peak?: boolean;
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
 * Hover shows what's in a dot in a tip over it (not the system's tooltip,
 * which comes late and small); the busiest is ringed.
 */
export function HeatRow({
  testId,
  cells,
  tone,
  square,
  strip,
  onPick,
}: {
  testId?: TestId;
  cells: readonly HeatCell[];
  tone: SourceTone;
  square?: boolean;
  strip?: boolean;
  onPick?: (index: number) => void;
}) {
  const [hovered, setHovered] = useState<number>();
  const target = testId ?? 'heat-row';
  const tip = (cell: HeatCell, index: number) => {
    if (hovered !== index || strip) return null;
    const [title, ...rest] = cell.label.split(' · ');
    return (
      <span className={styles.tip} role="presentation">
        <Text variant="meta">{title}</Text>
        {rest.length > 0 && <Text variant="mono">{rest.join(' · ')}</Text>}
        {cell.peak && <Text variant="meta">Busiest</Text>}
      </span>
    );
  };
  const classes = (cell: HeatCell, pick: boolean) =>
    [
      styles.dot,
      cell.level > 0 && styles[`l${cell.level}`],
      cell.muted && styles.muted,
      !strip && cell.peak && styles.peak,
      pick && cell.selected && styles.selected,
    ]
      .filter(Boolean)
      .join(' ');
  const hover = (index: number) => ({
    onPointerEnter: () => setHovered(index),
    onPointerLeave: () =>
      setHovered((current) => (current === index ? undefined : current)),
  });
  return (
    <div
      {...testAttrs(target)}
      className={`${styles.row} ${styles[tone]} ${square ? styles.square : ''} ${strip ? styles.strip : ''}`}
      style={{ ['--heat-cols' as string]: cells.length }}
    >
      {cells.map((cell, index) =>
        (cell.pickable ?? cell.level > 0) && onPick ? (
          <button
            {...testAttrs(testPart(target, 'cell'))}
            data-cell={index}
            key={index}
            type="button"
            tabIndex={-1}
            className={classes(cell, true)}
            aria-label={cell.label}
            aria-pressed={cell.selected ?? false}
            onClick={() => onPick(index)}
            {...hover(index)}
          >
            {tip(cell, index)}
          </button>
        ) : (
          <span
            {...testAttrs(testPart(target, 'cell'))}
            data-cell={index}
            key={index}
            className={classes(cell, false)}
            aria-label={cell.level > 0 ? cell.label : undefined}
            {...(cell.level > 0 ? hover(index) : {})}
          >
            {cell.level > 0 && tip(cell, index)}
          </span>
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
  testId,
  labels,
  strip,
}: {
  testId?: TestId;
  labels: readonly (string | null)[];
  /** Under a `strip` row. */
  strip?: boolean;
}) {
  return (
    <div
      {...testAttrs(testId, 'heat-axis')}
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
