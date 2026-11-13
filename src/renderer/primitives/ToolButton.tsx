import type { MouseEvent, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './ToolButton.module.css';

interface ToolButtonProps {
  testId?: TestId;
  icon: IconName;
  label: string;
  /** Shown after the name in the tooltip ("Snooze  H"). */
  shortcut?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  pressed?: boolean;
  /** On is a neutral fill, not the accent (a panel's toggle); in the title row (`bar`), on looks as off. */
  quiet?: boolean;
  /** `pin`: the icon in the pinned colour (a pinned issue's star). */
  tone?: 'pin';
  /**
   * `md`: 30×28 (title bar, toolbars). `header`: 28×26 (a panel header's
   * actions). `sm`: a 20×18 inline button (an event's ⋯ menu). `chat`:
   * 26×24, an Assistant answer's footer tools. `round`: a row-tall circle
   * on a soft fill (the sidebar header's Search and New issue).
   */
  size?: 'md' | 'header' | 'sm' | 'chat' | 'round' | 'bar';
  /** For buttons that open a menu. */
  popup?: boolean;
  /** Its menu is open: keep it highlighted. */
  expanded?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  /** Slides in when it appears (a control that comes and goes). */
  enter?: boolean;
}

const SIZE_CLASS = {
  md: styles.button,
  header: `${styles.button} ${styles.header}`,
  sm: `${styles.button} ${styles.sm}`,
  chat: `${styles.button} ${styles.chat}`,
  round: `${styles.button} ${styles.round}`,
  bar: `${styles.button} ${styles.bar}`,
};

function glyphSize(size: keyof typeof SIZE_CLASS, icon: IconName) {
  if (size === 'sm') return 'sm';
  if (size === 'bar') return 'row';
  if (size === 'header' || size === 'chat' || size === 'round') return 'header';
  return icon === 'menu' ? 'md' : 'lg';
}

/** Borderless icon button used in the title bar, toolbars and panel headers. */
export function ToolButton({
  testId,
  icon,
  label,
  shortcut,
  onClick,
  disabled,
  pressed,
  quiet,
  tone,
  size = 'md',
  popup,
  expanded,
  buttonRef,
  enter,
}: ToolButtonProps) {
  const className = [
    SIZE_CLASS[size],
    tone && styles[tone],
    quiet && styles.quiet,
    enter && styles.enter,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      ref={buttonRef}
      type="button"
      className={className}
      aria-haspopup={popup ? 'menu' : undefined}
      aria-expanded={popup ? !!expanded : undefined}
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label}  ${shortcut}` : label}
      data-shortcut={shortcut}
      data-icon={icon}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size={glyphSize(size, icon)} />
    </button>
  );
}
