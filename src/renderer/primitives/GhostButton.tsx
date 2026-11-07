import type { Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './GhostButton.module.css';

interface GhostButtonProps {
  testId?: TestId;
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
  /** The tooltip's name when it differs from the visible label. */
  title?: string;
  /**
   * `accent`: the Assistant's actions (✦ Generate), in the accent ink;
   * `bad`: something went wrong (the status bar's errors), in the bad ink.
   */
  tone?: 'accent' | 'bad';
  onClick?: () => void;
}

/** Quiet 24px toolbar button with an optional icon: `⚙ Display`. */
export function GhostButton({
  testId,
  icon,
  label,
  iconOnly,
  pressed,
  popup,
  buttonRef,
  shortcut,
  title,
  tone,
  onClick,
}: GhostButtonProps) {
  const name = title ?? label;
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      ref={buttonRef}
      type="button"
      className={[
        styles.ghost,
        iconOnly && styles.iconOnly,
        pressed && styles.on,
        tone === 'accent' && styles.accent,
        tone === 'bad' && styles.bad,
      ]
        .filter(Boolean)
        .join(' ')}
      aria-label={iconOnly ? label : undefined}
      title={
        shortcut ? `${name}  ${shortcut}` : iconOnly || title ? name : undefined
      }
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
