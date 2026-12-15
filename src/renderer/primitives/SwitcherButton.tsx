import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './SwitcherButton.module.css';

interface SwitcherButtonProps {
  testId?: TestId;
  /** What it switches between draws first (a `SiteMark`). */
  mark?: ReactNode;
  label: string;
  /** Its tooltip and accessible name, when the label alone is unclear. */
  title?: string;
  /** The sidebar's rail: the mark alone. */
  compact?: boolean;
  /** As wide as its label, not its row (a header's title: the Assistant page's chat). */
  fit?: boolean;
  /** Its menu is open. */
  expanded: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick: () => void;
}

/**
 * A row-tall button that drops a menu of what to switch to: a mark, its
 * name and ▾ (the sidebar's account switcher, the Assistant page's chat).
 */
export function SwitcherButton({
  testId,
  mark,
  label,
  title,
  compact,
  fit,
  expanded,
  buttonRef,
  onClick,
}: SwitcherButtonProps) {
  return (
    <button
      {...testAttrs(testId, 'button', title ?? label)}
      ref={buttonRef}
      type="button"
      className={[styles.button, compact && styles.compact, fit && styles.fit]
        .filter(Boolean)
        .join(' ')}
      aria-haspopup="menu"
      aria-expanded={expanded}
      aria-label={fit ? undefined : (title ?? label)}
      data-tooltip={title ?? label}
      onClick={onClick}
    >
      {mark}
      {!compact && (
        <>
          <span className={styles.label}>{label}</span>
          <span className={styles.chevron}>
            <Icon name="chevron-down" size="xs" />
          </span>
        </>
      )}
    </button>
  );
}
