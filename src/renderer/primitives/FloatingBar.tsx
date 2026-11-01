import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './FloatingBar.module.css';

/** A floating strip of actions on the pop surface (the bulk toolbar). */
export function FloatingBar({
  testId,
  label,
  children,
}: {
  testId?: TestId;
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      {...testAttrs(testId, 'floating-bar', label)}
      className={styles.bar}
      role="toolbar"
      aria-label={label}
    >
      {children}
    </div>
  );
}

/** What the bar is about (`3 selected`). */
export function FloatingBarLabel({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <span {...testAttrs(testId, 'floating-bar-label')} className={styles.label}>
      {children}
    </span>
  );
}

export function FloatingBarButton({
  testId,
  label,
  icon,
  shortcut,
  pressed,
  disabled,
  onClick,
}: {
  testId?: TestId;
  label: string;
  /** A 14px leading icon in the muted tone. */
  icon?: IconName;
  shortcut?: string;
  /** Its menu is open. */
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      type="button"
      disabled={disabled}
      className={pressed ? `${styles.button} ${styles.on}` : styles.button}
      aria-expanded={pressed}
      onClick={onClick}
    >
      {icon && (
        <span className={styles.icon}>
          <Icon name={icon} size="header" />
        </span>
      )}
      {label}
      {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
    </button>
  );
}

export function FloatingBarDivider() {
  return <span className={styles.divider} aria-hidden="true" />;
}
