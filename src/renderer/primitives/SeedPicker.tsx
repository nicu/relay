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

/**
 * The theme's colour (preference `seed`): a swatch per
 * preset, then any colour from the system's picker. The swatches show the
 * colours themselves, so they're the one place a primitive paints a value
 * it's given.
 */
export function SeedPicker({
  testId,
  label,
  value,
  onChange,
}: {
  testId?: TestId;
  label: string;
  /** `#rrggbb`. */
  value: string;
  onChange: (value: string) => void;
}) {
  const target = testId ?? 'seed-picker';
  const custom = !PRESETS.some((preset) => preset.value === value);
  return (
    <div
      {...testAttrs(target)}
      className={styles.picker}
      role="radiogroup"
      aria-label={label}
    >
      {PRESETS.map((preset) => (
        <button
          {...testAttrs(testPart(target, preset.name))}
          key={preset.value}
          type="button"
          role="radio"
          aria-checked={preset.value === value}
          aria-label={preset.name}
          title={preset.name}
          className={styles.swatch}
          style={{ background: preset.value }}
          onClick={() => onChange(preset.value)}
        />
      ))}
      <label
        {...testAttrs(testPart(target, 'custom'))}
        className={`${styles.swatch} ${styles.custom}`}
        title="Any colour"
        aria-checked={custom}
        role="radio"
        style={custom ? { background: value } : undefined}
      >
        <input
          {...testAttrs(testPart(target, 'custom-input'))}
          type="color"
          className={styles.input}
          aria-label="Any colour"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    </div>
  );
}
