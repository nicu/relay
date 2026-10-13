import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Overlay } from './Overlay';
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
    <Overlay
      level="sheet"
      label={label}
      panelRef={sheetRef}
      className={`${styles.sheet} ${styles[size]}`}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
    >
      {children}
    </Overlay>
  );
}
