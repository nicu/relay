import type { ReactNode } from 'react';
import { AccentText } from './AccentText';
import { Icon, type IconName } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './ChatDivider.module.css';

/**
 * A note between a chat's turns, never boxed: centred between two
 * hairlines, in faint text (reference/assistant-current §2 › System
 * events). A pause shows just its age (`── 18m ──`); an event leads with
 * its status icon and ends with one text-link action (`✓ Suggested in
 * Description · Show`, `↶ … discarded · Restore`, `■ Stopped · Continue`).
 * `tone="bad"`: an error, in red (`Retry`).
 */
export function ChatDivider({
  testId,
  icon,
  tone,
  action,
  children,
}: {
  testId?: TestId;
  icon?: IconName;
  /** `ok`: done (its icon green); `bad`: an error, all red. */
  tone?: 'ok' | 'bad';
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  const target = testId ?? 'chat-divider';
  return (
    <div
      {...testAttrs(target)}
      className={tone ? `${styles.divider} ${styles[tone]}` : styles.divider}
      role="separator"
    >
      <span className={styles.note}>
        {icon && (
          <span className={styles.icon}>
            <Icon name={icon} size="sm" />
          </span>
        )}
        <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
          {children}
        </span>
        {action && (
          <AccentText
            testId={testPart(target, 'action')}
            medium
            onClick={action.onClick}
          >
            {action.label}
          </AccentText>
        )}
      </span>
    </div>
  );
}
