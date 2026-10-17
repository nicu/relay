import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './PickerItem.module.css';

/**
 * A row of a popover picker (`PickerListContainer`, a virtual list that
 * handles its click and keys): a check mark when chosen; `focused` draws
 * the list's cursor.
 */
export function PickerItem({
  checked,
  meta,
  focused,
  mark = true,
  lead,
  children,
}: {
  checked: boolean;
  /** Before the label: a person's face. */
  lead?: ReactNode;
  /** Keeps the check mark's column; false for lists that never check (people to mention). */
  mark?: boolean;
  /** Quiet text on the right. */
  meta?: string;
  focused?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={focused ? `${styles.item} ${styles.focused}` : styles.item}>
      {mark && (
        <span className={styles.mark}>
          {checked && <Icon name="check" size="xs" />}
        </span>
      )}
      {lead}
      <span className={styles.label}>{children}</span>
      {meta && <span className={styles.meta}>{meta}</span>}
    </div>
  );
}

/** A small heading in a picker list, as tall as `--picker-heading-h`. */
export function PickerHeading({ children }: { children: ReactNode }) {
  return <span className={styles.heading}>{children}</span>;
}
