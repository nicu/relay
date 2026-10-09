import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './StatusPill.module.css';

interface StatusPillProps {
  tone: 'ok';
  icon?: IconName;
  children: ReactNode;
}

/** Rounded status label on a soft tint of its tone. */
export function StatusPill({ tone, icon, children }: StatusPillProps) {
  return (
    <span className={`${styles.pill} ${styles[tone]}`} role="status">
      {icon && <Icon name={icon} size="search" />}
      {children}
    </span>
  );
}
