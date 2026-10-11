import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './Notice.module.css';

/** An inline strip with an icon, a sentence and its actions; `warning` in the info tone. */
export function Notice({
  icon = 'status-change',
  tone = 'quiet',
  actions,
  children,
}: {
  icon?: IconName;
  tone?: 'quiet' | 'warning' | 'accent';
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.notice} ${styles[tone]}`} role="status">
      <span className={styles.icon}>
        <Icon name={icon} size="sm" />
      </span>
      <span className={styles.text}>{children}</span>
      {actions && <span className={styles.actions}>{actions}</span>}
    </div>
  );
}
