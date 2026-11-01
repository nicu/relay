import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './StatusPill.module.css';

interface StatusPillProps {
  testId?: TestId;
  tone: 'ok';
  icon?: IconName;
  children: ReactNode;
}

/** Rounded status label on a soft tint of its tone. */
export function StatusPill({ testId, tone, icon, children }: StatusPillProps) {
  return (
    <span
      {...testAttrs(testId, 'status-pill')}
      className={`${styles.pill} ${styles[tone]}`}
      role="status"
    >
      {icon && <Icon name={icon} size="search" />}
      {children}
    </span>
  );
}
