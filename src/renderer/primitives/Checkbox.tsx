import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Checkbox.module.css';

/** A labelled 14px checkbox; accent fill when checked. */
export function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className={styles.check}>
      <input
        type="checkbox"
        className={styles.input}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className={checked ? `${styles.box} ${styles.on}` : styles.box}>
        {checked && <Icon name="check" size="xs" />}
      </span>
      <span className={styles.label}>{children}</span>
    </label>
  );
}
