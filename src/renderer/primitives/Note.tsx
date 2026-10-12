import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Note.module.css';

/**
 * A quiet inset note with a leading icon ("Check: In review with no test
 * steps"), and an optional link at its right end ("Edit").
 */
export function Note({
  icon,
  action,
  plain = false,
  children,
}: {
  icon: IconName;
  action?: { label: string; onClick: () => void };
  /** No inset box: a faint line under other content ("Always kept: …"). */
  plain?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={plain ? `${styles.note} ${styles.plain}` : styles.note}>
      <Icon name={icon} size="sm" />
      <span>{children}</span>
      {action && (
        <button
          type="button"
          className={styles.action}
          onClick={action.onClick}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
