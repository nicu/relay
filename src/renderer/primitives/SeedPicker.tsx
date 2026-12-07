import type { CSSProperties } from 'react';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './SeedPicker.module.css';

/** Seeds to start from: hues around the wheel, light ones (Mint, Yellow) too. */
const PRESETS = [
  { name: 'Indigo', value: '#5e6ad2' },
  { name: 'Blue', value: '#2f7fd8' },
  { name: 'Teal', value: '#0f8b8d' },
  { name: 'Mint', value: '#8ee3b9' },
  { name: 'Green', value: '#2e9e5b' },
  { name: 'Olive', value: '#7d8a2e' },
  { name: 'Yellow', value: '#ffd43b' },
  { name: 'Amber', value: '#d69a1f' },
  { name: 'Orange', value: '#e0663a' },
  { name: 'Rose', value: '#d9485f' },
  { name: 'Magenta', value: '#c2549d' },
  { name: 'Violet', value: '#8a5cd1' },
  { name: 'Brown', value: '#8b6b4a' },
  { name: 'Slate', value: '#5b6b7a' },
];

/** A colour to pick: its name and `#rrggbb`. */
export type SeedPreset = { name: string; value: string };

/**
 * A colour of the theme: a swatch per preset, then any colour from the
 * system's picker. The theme's colour (preference `seed`) by default; with
 * `preview`, a mode's background (`darkBackground`, `lightBackground`),
 * each swatch a small sidebar and page in that mode drawn from it
 * (tokens.css derives them again under `data-bg-preview`). The swatches show
 * the colours themselves, so they're the one place a primitive paints a
 * value it's given.
 */
export function SeedPicker({
  testId,
  label,
  value,
  presets = PRESETS,
  preview,
  anyColour = true,
  onChange,
}: {
  testId?: TestId;
  label: string;
  /** `#rrggbb`. */
  value: string;
  presets?: readonly SeedPreset[];
  /** Draw each colour as this mode's background. */
  preview?: 'dark' | 'light';
  /** Ends with any colour from the system's picker; off: the presets only. */
  anyColour?: boolean;
  onChange: (value: string) => void;
}) {
  const target = testId ?? 'seed-picker';
  const custom = !presets.some((preset) => preset.value === value);
  const kind = preview ? `${styles.swatch} ${styles[preview]}` : styles.swatch;
  // A background swatch redraws its mode's preview from its own colour.
  const paint = (colour: string): CSSProperties =>
    preview
      ? ({ [`--bg-${preview}`]: colour } as CSSProperties)
      : // '' is Automatic: the window's frame as derived (`--desk`).
        { background: colour || 'var(--desk)' };
  const inside = preview && (
    <>
      <span className={styles.side} />
      <span className={styles.page} />
    </>
  );
  return (
    <div
      {...testAttrs(target)}
      className={styles.picker}
      role="radiogroup"
      aria-label={label}
    >
      {presets.map((preset) => (
        <button
          {...testAttrs(testPart(target, preset.name))}
          key={preset.value}
          type="button"
          role="radio"
          aria-checked={preset.value === value}
          aria-label={preset.name}
          title={preset.name}
          className={kind}
          data-bg-preview={preview}
          style={paint(preset.value)}
          onClick={() => onChange(preset.value)}
        >
          {inside}
        </button>
      ))}
      {anyColour && (
        <label
          {...testAttrs(testPart(target, 'custom'))}
          className={`${kind} ${styles.custom}`}
          title="Any colour"
          aria-checked={custom}
          role="radio"
          data-bg-preview={preview}
          data-picked={custom || undefined}
          style={custom ? paint(value) : undefined}
        >
          {custom && inside}
          <input
            {...testAttrs(testPart(target, 'custom-input'))}
            type="color"
            className={styles.input}
            aria-label="Any colour"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
      )}
    </div>
  );
}
