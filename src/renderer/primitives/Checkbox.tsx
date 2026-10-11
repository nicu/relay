import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Checkbox.module.css';

/** A labelled 14px checkbox; accent fill when checked, dimmed when disabled. */
export function Checkbox({
  checked,
  disabled = false,
  title,
  onChange,
  children,
}: {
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
        type="checkbox"
        className={styles.input}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className={checked ? `${styles.box} ${styles.on}` : styles.box}>
        {checked && <Icon name="check" size="xs" />}
      </span>
      <span className={styles.label}>{children}</span>
    </label>
  );
}
