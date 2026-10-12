import type { ReactNode } from 'react';
import styles from './Button.module.css';

interface ButtonProps {
  /** `primary`: the one main action. `default`: secondary. `flat`: quiet. `danger`: a main action that can't be undone. */
  variant?: 'primary' | 'default' | 'flat' | 'danger';
  /** `xs`: 24px, in a composer's row. `sm`: 26px toolbar control. `md`: 28px dialog control. */
  size?: 'xs' | 'sm' | 'md';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  /** Keyboard hint shown after the label (`E`, `⌘↵`). */
  shortcut?: string;
  /** For buttons that open a menu or popover. */
  expanded?: boolean;
  /** Tooltip (why it's disabled). */
  title?: string;
  children: ReactNode;
}

export function Button({
  variant = 'default',
  size = 'sm',
  type = 'button',
  disabled,
  onClick,
  shortcut,
  expanded,
  title,
  children,
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${styles.button} ${styles[variant]} ${styles[size]}`}
      disabled={disabled}
      aria-expanded={expanded}
      title={title}
      onClick={onClick}
    >
      {children}
      {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
    </button>
  );
}
