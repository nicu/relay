import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './PickerItem.module.css';

/**
 * A row of a popover picker (`PickerListContainer`, a virtual list that
 * handles its click and keys): a check mark at its end, before its count,
 * when chosen (no column kept for it either side); `focused` draws the
 * list's cursor.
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
  /** Shows the check mark when chosen; false for lists that never check (people to mention). */
  mark?: boolean;
  /** Quiet text on the right. */
  meta?: string;
  focused?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={[
        styles.item,
        mark && checked && styles.chosen,
        focused && styles.focused,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {lead}
      <span className={styles.label}>{children}</span>
      {mark && checked && (
        <span className={styles.mark}>
          <Icon name="check" size="sm" />
        </span>
      )}
      {meta && <span className={styles.meta}>{meta}</span>}
    </div>
  );
}

/** A small heading in a picker list, as tall as `--picker-heading-h`. */
export function PickerHeading({ children }: { children: ReactNode }) {
  return <span className={styles.heading}>{children}</span>;
}
