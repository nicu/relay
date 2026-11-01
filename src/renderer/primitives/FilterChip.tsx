import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './FilterChip.module.css';

/**
 * A filter, in segments: what it filters (`Assignee`), how (`is`),
 * the value (faces and names), and a button that removes it.
 */
export function FilterChip({
  testId,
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
  testId?: TestId;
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
  const target = testId ?? deriveTestId('filter-chip', field);
  return (
    <span {...testAttrs(target)} className={styles.chip}>
      <span
        {...testAttrs(testPart(target, 'field'))}
        className={`${styles.part} ${styles.key}`}
      >
        {icon}
        {field}
      </span>
      <span
        {...testAttrs(testPart(target, 'op'))}
        className={`${styles.part} ${styles.key}`}
      >
        {op}
      </span>
      {onValue ? (
        <button
          {...testAttrs(testPart(target, 'value'))}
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
        <span
          {...testAttrs(testPart(target, 'value'))}
          className={`${styles.part} ${styles.value}`}
        >
          {value}
        </span>
      )}
      {onRemove && (
        <button
          {...testAttrs(testPart(target, 'remove'))}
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
