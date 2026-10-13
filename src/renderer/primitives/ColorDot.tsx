import type { EpicTone } from '../../shared/workflow';
import styles from './ColorDot.module.css';

/** A round colour choice (a tab group's colour); `selected` draws a ring. */
export function ColorDot({
  tone,
  label,
  selected,
  onSelect,
}: {
  tone: EpicTone;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      className={[styles.dot, styles[`epic${tone}`], selected && styles.on]
        .filter(Boolean)
        .join(' ')}
      onClick={onSelect}
    />
  );
}
