import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Notice.module.css';

/** An inline strip with an icon, a sentence and its actions; `warning` in the info tone. */
export function Notice({
  testId,
  icon = 'status-change',
  tone = 'quiet',
  actions,
  children,
}: {
  testId?: TestId;
  icon?: IconName;
  tone?: 'quiet' | 'warning' | 'accent';
  actions?: ReactNode;
  children: ReactNode;
}) {
  const target = testId ?? 'notice';
  return (
    <div
      {...testAttrs(target)}
      className={`${styles.notice} ${styles[tone]}`}
      role="status"
    >
      <span className={styles.icon}>
        <Icon name={icon} size="sm" />
      </span>
      <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
        {children}
      </span>
      {actions && <span className={styles.actions}>{actions}</span>}
    </div>
  );
}
