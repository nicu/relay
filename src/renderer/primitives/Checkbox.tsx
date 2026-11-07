import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './Checkbox.module.css';

/**
 * The box alone, drawn as a checkbox's (a menu row's toggle, which runs
 * from the row's own click handling, not an input).
 */
export function CheckboxBox({ checked }: { checked: boolean }) {
  return (
    <span className={checked ? `${styles.box} ${styles.on}` : styles.box}>
      <span className={styles.tick}>
        <Icon name="check" size="xs" />
      </span>
    </span>
  );
}

/** A labelled 14px checkbox; accent fill when checked, dimmed when disabled. */
export function Checkbox({
  testId,
  checked,
  disabled = false,
  title,
  onChange,
  children,
}: {
  testId?: TestId;
  checked: boolean;
  disabled?: boolean;
  /** Tooltip, e.g. why it is disabled. */
  title?: string;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label
      className={disabled ? `${styles.check} ${styles.disabled}` : styles.check}
      title={title}
    >
      <input
        {...testAttrs(testId, 'checkbox', children)}
        type="checkbox"
        className={styles.input}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      {/* The tick is always there, hidden when off: the box's baseline (and
          so the whole checkbox's, inside a line of text) never moves. */}
      <span className={checked ? `${styles.box} ${styles.on}` : styles.box}>
        <span className={styles.tick}>
          <Icon name="check" size="xs" />
        </span>
      </span>
      <span className={styles.label}>{children}</span>
    </label>
  );
}
