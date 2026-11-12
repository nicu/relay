import { useEffect, useState, type CSSProperties } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Slider.module.css';

/**
 * A level picked by dragging (a theme's contrast): a track filled up to its
 * knob, the value beside it. It follows the drag at once and reports the
 * value as it moves; arrows step it, as a native range does.
 */
export function Slider({
  testId,
  label,
  value,
  min = 0,
  max = 100,
  onChange,
}: {
  testId?: TestId;
  label: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  // Shown at once while dragging; the saved value catches up.
  const [shown, setShown] = useState(value);
  useEffect(() => setShown(value), [value]);
  const fill = ((shown - min) / (max - min)) * 100;
  return (
    <span className={styles.slider}>
      <input
        {...testAttrs(testId, 'slider', label)}
        className={styles.range}
        type="range"
        min={min}
        max={max}
        step={1}
        value={shown}
        aria-label={label}
        style={{ '--fill': `${fill}%` } as CSSProperties}
        onChange={(event) => {
          const next = Number(event.target.value);
          setShown(next);
          onChange(next);
        }}
      />
      <span className={styles.value}>{shown}</span>
    </span>
  );
}
