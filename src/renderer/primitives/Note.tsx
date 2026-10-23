import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Note.module.css';

/**
 * A quiet inset note with a leading icon ("Check: In review with no test
 * steps"), and an optional link at its right end ("Edit"), or a control
 * (`end`). Its text keeps to one line when there's an `end`.
 */
export function Note({
  icon,
  action,
  plain = false,
  end,
  children,
}: {
  icon: IconName;
  action?: { label: string; onClick: () => void };
  /** At its right end instead of `action` (a ghost button that opens a menu). */
  end?: ReactNode;
  /** No inset box: a faint line under other content ("Always kept: …"). */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={plain ? `${styles.note} ${styles.plain}` : styles.note}>
      <Icon name={icon} size="sm" />
      <span className={styles.text}>{children}</span>
      {action && (
        <button
          type="button"
          className={styles.action}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
      {end && <span className={styles.end}>{end}</span>}
    </div>
  );
}
