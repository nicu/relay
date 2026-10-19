import type { Ref } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './GhostButton.module.css';

interface GhostButtonProps {
  icon?: IconName;
  label: string;
  /** Shows only the icon; `label` becomes the accessible name and tooltip. */
  iconOnly?: boolean;
  /** Shown as on while the thing it opens is open. */
  pressed?: boolean;
  /** Set when the button opens a popup. */
  popup?: 'dialog' | 'menu';
  buttonRef?: Ref<HTMLButtonElement>;
  /** Shown after the name in the tooltip. */
  shortcut?: string;
  onClick?: () => void;
}

/** Quiet 24px toolbar button with an optional icon: `⚙ Display`. */
export function GhostButton({
  icon,
  label,
  iconOnly,
  pressed,
  popup,
  buttonRef,
  shortcut,
  onClick,
}: GhostButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={[
        styles.ghost,
        iconOnly && styles.iconOnly,
        pressed && styles.on,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={iconOnly ? label : undefined}
      title={shortcut ? `${label}  ${shortcut}` : iconOnly ? label : undefined}
      data-shortcut={shortcut}
      data-icon={icon}
      aria-haspopup={popup}
      aria-expanded={popup ? !!pressed : undefined}
      aria-pressed={popup ? undefined : pressed}
      onClick={onClick}
    >
      {icon && <Icon name={icon} size="sm" />}
      {!iconOnly && label}
    </button>
  );
}
