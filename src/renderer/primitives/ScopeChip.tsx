import type { ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './ScopeChip.module.css';

/**
 * A quiet tag on an inset: what a chat with the Assistant is about (the
 * issue's key, the repositories, Code). `on` tints it with the accent (Code on). A
 * button when it does something: `onClick`, with `pressed` for a toggle
 * or `popup` for what it opens.
 *
 * `shape="pill"`: a recipe over a chat (reference/assistant-current §6), a
 * taller rounded chip in the text colour, led by its `mark` (the ✦) in the
 * accent; `outlined` (the strip's `All…`) drops the fill for a faint
 * outline.
 */
export function ScopeChip({
  icon,
  mark,
  shape = 'tag',
  outlined,
  mono,
  on,
  pressed,
  popup,
  title,
  buttonRef,
  onClick,
  children,
}: {
  icon?: IconName;
  /** Leads in the accent, a size up from `icon` (a recipe's ✦). */
  mark?: IconName;
  shape?: 'tag' | 'pill';
  outlined?: boolean;
  mono?: boolean;
  on?: boolean;
  pressed?: boolean;
  popup?: 'dialog' | 'menu';
  title?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick?: () => void;
  children: ReactNode;
}) {
  const className = [
    styles.chip,
    shape === 'pill' && styles.pill,
    outlined && styles.outlined,
    on && styles.on,
    mono && styles.mono,
    onClick && styles.button,
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {mark && (
        <span className={styles.mark}>
          <Icon name={mark} size="sm" />
        </span>
      )}
      {icon && <Icon name={icon} size="xs" />}
      <span className={styles.text}>{children}</span>
    </>
  );
  if (!onClick) {
    return (
      <span className={className} title={title}>
        {content}
      </span>
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      className={className}
      title={title}
      data-icon={icon}
      aria-pressed={popup ? undefined : pressed}
      aria-haspopup={popup}
      aria-expanded={popup ? !!pressed : undefined}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
