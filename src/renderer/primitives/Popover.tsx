import type { ReactNode, Ref } from 'react';
import styles from './Popover.module.css';

interface PopoverProps {
  label: string;
  /** A strip on the footer tone under the body (Reset · Set as default). */
  footer?: ReactNode;
  popoverRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** Floating panel on the pop surface, with a soft shadow and hairline. */
export function Popover({ label, footer, popoverRef, children }: PopoverProps) {
  return (
    <div
      ref={popoverRef}
      className={styles.popover}
      role="dialog"
      aria-label={label}
    >
      <div className={styles.body}>{children}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </div>
  );
}
