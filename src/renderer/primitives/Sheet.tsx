import type { KeyboardEvent, ReactNode, Ref } from 'react';
import styles from './Sheet.module.css';

/**
 * A large modal sheet centred over the window, on a scrim that dismisses it.
 * `size` picks its box from tokens (`dryRun`: the dry run's list and detail;
 * `settings`: Settings' nav beside its page). The caller draws the close
 * button (in a header, or pinned to a corner).
 */
export function ModalSheet({
  sheetRef,
  label,
  size,
  onDismiss,
  onKeyDown,
  children,
}: {
  sheetRef?: Ref<HTMLDivElement>;
  label: string;
  size: 'dryRun' | 'settings';
  onDismiss: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return (
    <>
      <div className={styles.scrim} onMouseDown={onDismiss} />
      <div
        ref={sheetRef}
        className={`${styles.sheet} ${styles[size]}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </>
  );
}
