import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import styles from './FilterChip.module.css';

/**
 * A filter, in segments: what it filters (`Assignee`), how (`is`),
 * the value (faces and names), and a button that removes it.
 */
export function FilterChip({
  icon,
  field,
  op,
  value,
  valueLabel,
  valueRef,
  onValue,
  removeLabel,
  onRemove,
}: {
  icon?: ReactNode;
  field: string;
  op: string;
  value: ReactNode;
  /** Set when the value opens its choices: what the button says. */
  valueLabel?: string;
  valueRef?: Ref<HTMLButtonElement>;
  onValue?: () => void;
  removeLabel: string;
  /** None: nothing to remove (the filter lets everything through). */
  onRemove?: () => void;
}) {
  return (
    <span className={styles.chip}>
      <span className={`${styles.part} ${styles.key}`}>
        {icon}
        {field}
      </span>
      <span className={`${styles.part} ${styles.key}`}>{op}</span>
      {onValue ? (
        <button
          ref={valueRef}
          type="button"
          className={`${styles.part} ${styles.value} ${styles.pick}`}
          title={valueLabel}
          aria-haspopup="dialog"
          onClick={onValue}
        >
          {value}
        </button>
      ) : (
        <span className={`${styles.part} ${styles.value}`}>{value}</span>
      )}
      {onRemove && (
        <button
          type="button"
          className={styles.remove}
          title={removeLabel}
          aria-label={removeLabel}
          onClick={onRemove}
        >
          <Icon name="close" size="xs" />
        </button>
      )}
    </span>
  );
}

/** Small overlapping faces inside a `FilterChip`'s value. */
export function ChipFaces({ children }: { children: ReactNode }) {
  return <span className={styles.faces}>{children}</span>;
}
