import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Note.module.css';

/**
 * A quiet inset note with a leading icon ("Check: In review with no test
 * steps"), and an optional link at its right end ("Edit"), or a control
 * (`end`). Its text keeps to one line when there's an `end`.
 */
export function Note({
  testId,
  icon,
  action,
  plain = false,
  end,
  children,
}: {
  testId?: TestId;
  icon: IconName;
  action?: { label: string; onClick: () => void };
  /** At its right end instead of `action` (a ghost button that opens a menu). */
  end?: ReactNode;
  /** No inset box: a faint line under other content ("Always kept: …"). */
  plain?: boolean;
  children: ReactNode;
}) {
  const target = testId ?? 'note';
  return (
    <div
      {...testAttrs(target)}
      className={plain ? `${styles.note} ${styles.plain}` : styles.note}
    >
      <Icon name={icon} size="sm" />
      <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
        {children}
      </span>
      {action && (
        <button
          {...testAttrs(testPart(target, 'action'))}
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
