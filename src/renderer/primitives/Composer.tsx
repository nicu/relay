import type { ReactNode } from 'react';
import styles from './Composer.module.css';

/**
 * The comment box docked under a panel: the editor (a `RichTextEditor`,
 * `composer` variant) over a row of buttons (secondary ones first, the
 * primary one at the end).
 */
export function Composer({
  editor,
  disabled,
  title,
  actions,
  primary,
}: {
  editor: ReactNode;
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
        <div className={styles.input}>{editor}</div>
        <div className={styles.row}>
          {actions}
          <span className={styles.spacer} />
          {primary}
        </div>
      </div>
    </div>
  );
}
