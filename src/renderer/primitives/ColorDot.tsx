import type { EpicTone } from '../../shared/workflow';
import { testAttrs, type TestId } from './testId';
import styles from './ColorDot.module.css';
import tones from './tones.module.css';

/** A round colour choice (a tab group's colour); `selected` draws a ring. */
export function ColorDot({
  testId,
  tone,
  label,
  selected,
  onSelect,
}: {
  testId?: TestId;
  tone: EpicTone;
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      {...testAttrs(testId, 'color-dot', label)}
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      className={[styles.dot, tones[`epic${tone}`], selected && styles.on]
        .filter(Boolean)
        .join(' ')}
      onClick={onSelect}
    />
  );
}
