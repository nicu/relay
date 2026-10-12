import type { ReactNode } from 'react';
import styles from './Composer.module.css';

/**
 * The comment box docked under a panel: a short textarea over a row of
 * buttons (secondary ones first, the primary one at the end).
 */
export function Composer({
  placeholder,
  label,
  disabled,
  title,
  actions,
  primary,
}: {
  placeholder: string;
  /** The textarea's accessible name. */
  label: string;
  disabled?: boolean;
  /** Tooltip over the whole box (why it's disabled). */
  title?: string;
  /** Secondary buttons, at the start of the row. */
  actions?: ReactNode;
  /** The main button, at the end of the row. */
  primary: ReactNode;
}) {
  return (
    <div className={styles.dock}>
      <div
        className={disabled ? `${styles.box} ${styles.disabled}` : styles.box}
        title={title}
      >
        <textarea
          className={styles.input}
          aria-label={label}
          placeholder={placeholder}
          disabled={disabled}
          title={title}
        />
        <div className={styles.row}>
          {actions}
          <span className={styles.spacer} />
          {primary}
        </div>
      </div>
    </div>
  );
}
