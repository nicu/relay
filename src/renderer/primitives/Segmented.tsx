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
  /** Stretch the labels track to the full width (popover fields). */
  fill?: boolean;
  onChange: (value: V) => void;
}

/**
 * One-of-several switch (Inbox's `All | Unread`): a track with the chosen
 * segment raised. A segment shows its icon (list / board) or its label.
 */
export function Segmented<V extends string>({
  options,
  value,
  label,
  fill,
  onChange,
}: SegmentedProps<V>) {
  return (
    <div
      className={fill ? `${styles.group} ${styles.fill}` : styles.group}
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
          data-icon={option.icon}
          className={[
            styles.segment,
            option.icon && styles.icon,
            option.value === value && styles.on,
          ]
            .filter(Boolean)
            .join(' ')}
          onClick={() => onChange(option.value)}
        >
          {option.icon ? <Icon name={option.icon} size="sm" /> : option.label}
        </button>
      ))}
    </div>
  );
}
