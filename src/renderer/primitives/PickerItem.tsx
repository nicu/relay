import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './PickerItem.module.css';

/** A row in a popover picker; a check mark when chosen. */
export function PickerItem({
  checked,
  meta,
  onToggle,
  children,
}: {
  checked: boolean;
  /** Quiet text on the right. */
  meta?: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      className={styles.item}
      onClick={onToggle}
    >
      <span className={styles.mark}>
        {checked && <Icon name="check" size="xs" />}
      </span>
      <span className={styles.label}>{children}</span>
      {meta && <span className={styles.meta}>{meta}</span>}
    </button>
  );
}

/** A scrolling column of picker rows under optional headings. */
export function PickerList({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.list} role="menu" aria-label={label}>
      {children}
    </div>
  );
}

/** A small heading in a picker list. */
export function PickerHeading({ children }: { children: ReactNode }) {
  return <span className={styles.heading}>{children}</span>;
}
