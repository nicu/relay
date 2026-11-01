import type { ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './Button.module.css';

interface ButtonProps {
  testId?: TestId;
  /**
   * `primary`: the one main action. `default`: secondary. `flat`: quiet.
   * `danger`: a main action that can't be undone. `raised`: a settings
   * control on a soft raised widget; `raisedDanger` the same in red text;
   * `pick` the same, dropping a menu (trailing chevron).
   */
  variant?:
    | 'primary'
    | 'default'
    | 'flat'
    | 'danger'
    | 'raised'
    | 'raisedDanger'
    | 'pick';
  /**
   * `xs`: 24px, in a composer's row. `sm`: 26px toolbar control. `md`: 28px
   * dialog control. `control`: 28px settings control, compact text.
   */
  size?: 'xs' | 'sm' | 'md' | 'control';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  /** Keyboard hint shown after the label (`E`, `⌘↵`). */
  shortcut?: string;
  /** Trailing glyph (an outgoing link's arrow). */
  icon?: IconName;
  /** Leading glyph (`📅 Schedule…`). */
  lead?: IconName;
  /** For buttons that open a menu or popover. */
  expanded?: boolean;
  /** Accessible name when the text alone is unclear. */
  label?: string;
  /** Tooltip (why it's disabled). */
  title?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  children: ReactNode;
}

export function Button({
  testId,
  variant = 'default',
  size = 'sm',
  type = 'button',
  disabled,
  onClick,
  shortcut,
  icon,
  lead,
  expanded,
  label,
  title,
  buttonRef,
  children,
}: ButtonProps) {
  const pick = variant === 'pick';
  return (
    <button
      {...testAttrs(testId, 'button', label ?? children)}
      ref={buttonRef}
      type={type}
      className={`${styles.button} ${styles[variant]} ${styles[size]}`}
      disabled={disabled}
      aria-label={label}
      aria-haspopup={pick ? 'menu' : undefined}
      aria-expanded={pick ? !!expanded : expanded}
      title={title}
      onClick={onClick}
    >
      {lead && (
        <span className={styles.icon}>
          <Icon name={lead} size="xs" />
        </span>
      )}
      {children}
      {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
      {pick && (
        <span className={styles.icon}>
          <Icon name="chevron-down" size="xs" />
        </span>
      )}
      {icon && (
        <span className={styles.icon}>
          <Icon name={icon} size="xs" />
        </span>
      )}
    </button>
  );
}
