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
   * `md`: 28×28 (toolbars, an Assistant answer's footer tools). `header`:
   * 28×28 too (a panel header's actions), its hover a circle as every
   * size's, as Linear's. `bar`: the title bar's row, 26×24.
   * `sm`: a 20×20 inline button (an event's ⋯ menu). `round`: a row-tall
   * circle on a soft fill (the sidebar header's Search and New issue).
   * `pill`: a round pill as tall as a value's pill beside it (Details'
   * status actions), filled and edged as Linear's.
   */
  size?: 'md' | 'header' | 'sm' | 'round' | 'bar' | 'pill';
  /**
   * Filled and edged as a pill beside it, not only on hover (More fields'
   * ⋯ by the Link chip); every `pill` is.
   */
  raised?: boolean;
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
  round: `${styles.button} ${styles.round}`,
  bar: `${styles.button} ${styles.bar}`,
  pill: `${styles.button} ${styles.pill} ${styles.raised}`,
};

function glyphSize(size: keyof typeof SIZE_CLASS) {
  if (size === 'sm') return 'sm';
  if (size === 'bar') return 'row';
  if (size === 'header' || size === 'round' || size === 'pill') return 'sm';
  return 'md';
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
  raised,
  popup,
  expanded,
  buttonRef,
  enter,
}: ToolButtonProps) {
  const className = [
    SIZE_CLASS[size],
    tone && styles[tone],
    quiet && styles.quiet,
    raised && styles.raised,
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
      data-tooltip={label}
      data-shortcut={shortcut}
      data-icon={icon}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size={glyphSize(size)} />
    </button>
  );
}
