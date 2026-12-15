import type { ReactElement, ReactNode, Ref } from 'react';
import { Kbd } from './Kbd';
import { Icon, type IconName } from './Icon';
import { menuAnchor, type MenuPoint } from './menuAnchor';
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
  /**
   * Leading glyph (`📅 Schedule…`), or what the value is drawn with
   * elsewhere (a `pick`'s type icon, face or priority dot: `menuLeads`).
   */
  lead?: IconName | ReactElement;
  /** For buttons that open a menu or popover. */
  expanded?: boolean;
  /** Accessible name when the text alone is unclear. */
  label?: string;
  /** Tooltip (why it's disabled). */
  title?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  /**
   * A ⌄ at the button's end, in the same pill, dropping a menu of where
   * the action goes (Ask's `Send to`). Its own control, so the action
   * and its menu stay one piece in a row that wraps.
   */
  menu?: {
    testId?: TestId;
    label: string;
    expanded?: boolean;
    onMenu: (at: MenuPoint) => void;
  };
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
  menu,
  children,
}: ButtonProps) {
  const pick = variant === 'pick';
  const button = (
    <button
      {...testAttrs(testId, 'button', label ?? children)}
      ref={buttonRef}
      type={type}
      className={`${styles.button} ${styles[variant]} ${styles[size]}${menu ? ` ${styles.main}` : ''}`}
      disabled={disabled}
      aria-label={label}
      aria-haspopup={pick ? 'menu' : undefined}
      aria-expanded={pick ? !!expanded : expanded}
      data-tooltip={title}
      onClick={onClick}
    >
      {typeof lead === 'string' ? (
        <span className={styles.icon}>
          <Icon name={lead} size="xs" />
        </span>
      ) : (
        lead && <span className={styles.lead}>{lead}</span>
      )}
      {children}
      {shortcut && <Kbd>{shortcut}</Kbd>}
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
  if (!menu) return button;
  return (
    <span className={styles.split}>
      {button}
      <button
        {...testAttrs(menu.testId, 'button', menu.label)}
        type="button"
        className={`${styles.button} ${styles[variant]} ${styles[size]} ${styles.caret}`}
        aria-label={menu.label}
        aria-haspopup="menu"
        aria-expanded={!!menu.expanded}
        data-tooltip={menu.label}
        onClick={(event) => {
          event.stopPropagation();
          // Under the whole pill, lined up with the action it changes.
          const pill = event.currentTarget.parentElement;
          menu.onMenu(menuAnchor(pill ?? event.currentTarget));
        }}
      >
        <Icon name="chevron-down" size="xs" />
      </button>
    </span>
  );
}
