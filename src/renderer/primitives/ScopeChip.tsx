import type { ReactNode, Ref } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './ScopeChip.module.css';

/**
 * A quiet tag on an inset: what a chat with the Assistant is about (the
 * issue's key, the repositories, Code). `on` tints it with the accent (Code on). A
 * button when it does something: `onClick`, with `pressed` for a toggle
 * or `popup` for what it opens.
 */
export function ScopeChip({
  testId,
  icon,
  mono,
  on,
  pressed,
  popup,
  title,
  buttonRef,
  onClick,
  children,
}: {
  testId?: TestId;
  icon?: IconName;
  mono?: boolean;
  on?: boolean;
  pressed?: boolean;
  popup?: 'dialog' | 'menu';
  title?: string;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick?: () => void;
  children: ReactNode;
}) {
  const test = testAttrs(testId, 'scope-chip', children);
  const className = [
    styles.chip,
    on && styles.on,
    mono && styles.mono,
    onClick && styles.button,
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {icon && <Icon name={icon} size="xs" />}
      <span className={styles.text}>{children}</span>
    </>
  );
  if (!onClick) {
    return (
      <span {...test} className={className} title={title}>
        {content}
      </span>
    );
  }
  return (
    <button
      {...test}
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
