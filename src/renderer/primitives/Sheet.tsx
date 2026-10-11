import type { KeyboardEvent, ReactNode, Ref } from 'react';
import styles from './Sheet.module.css';

/**
 * A large modal sheet centred over the window, on a scrim that dismisses it.
 * `size` picks its box from tokens (`dryRun`: the dry run's list and detail).
 * Its own header carries the close button.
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
  size: 'dryRun';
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
