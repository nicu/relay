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
  children,
}: {
  icon: IconName;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <div className={styles.note}>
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
