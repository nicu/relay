import type { ReactNode, Ref } from 'react';
import styles from './Menu.module.css';

/** A floating menu on the pop surface. */
export function Menu({
  label,
  menuRef,
  children,
}: {
  label: string;
  menuRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  return (
    <div ref={menuRef} className={styles.menu} role="menu" aria-label={label}>
      {children}
    </div>
  );
}

/** A small heading inside a menu; `divided` adds a hairline above it. */
export function MenuHeading({
  divided,
  children,
}: {
  divided?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={
        divided ? `${styles.heading} ${styles.divided}` : styles.heading
      }
    >
      {children}
    </span>
  );
}

/** A menu row: label, and a quiet value on the right. */
export function MenuItem({
  label,
  meta,
  onSelect,
}: {
  label: string;
  meta?: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={styles.item}
      onClick={onSelect}
    >
      {label}
      {meta && <span className={styles.meta}>{meta}</span>}
    </button>
  );
}
