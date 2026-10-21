import type { ReactNode } from 'react';
import styles from './Composer.module.css';

/**
 * The comment box docked under a panel: the editor (a `RichTextEditor`,
 * `composer` variant) over a row of buttons (secondary ones first, the
 * primary one at the end). `docked={false}`: the box alone, with no dock
 * line or padding (the Assistant page's centred ask box).
 */
export function Composer({
  editor,
  disabled,
  title,
  actions,
  primary,
  docked = true,
}: {
  editor: ReactNode;
  docked?: boolean;
  disabled?: boolean;
  /** Tooltip over the whole box (why it's disabled). */
  title?: string;
  /** Secondary buttons, at the start of the row. */
  actions?: ReactNode;
  /** The main button, at the end of the row. */
  primary: ReactNode;
}) {
  return (
    <div className={docked ? styles.dock : styles.free}>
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
