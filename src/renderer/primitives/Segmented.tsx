import { Icon, type IconName } from './Icon';
import styles from './Segmented.module.css';

export interface SegmentedOption<V extends string> {
  value: V;
  /** Icon-only segment; without one, the label is shown. */
  icon?: IconName;
  label: string;
}

interface SegmentedProps<V extends string> {
  options: readonly SegmentedOption<V>[];
  value: V;
  label: string;
  /** `icons`: compact outlined switch. `labels`: full-width text track. */
  variant?: 'icons' | 'labels';
  onChange: (value: V) => void;
}

/** One-of-several switch: icons (list / board) or labels (grouping). */
export function Segmented<V extends string>({
  options,
  value,
  label,
  variant = 'icons',
  onChange,
}: SegmentedProps<V>) {
  return (
    <div
      className={
        variant === 'labels' ? `${styles.group} ${styles.labels}` : styles.group
      }
      role="radiogroup"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={option.icon ? option.label : undefined}
          title={option.icon ? option.label : undefined}
          className={
            option.value === value
              ? `${styles.segment} ${styles.on}`
              : styles.segment
          }
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <Icon name={option.icon} size="sm" /> : option.label}
        </button>
      ))}
    </div>
  );
}
