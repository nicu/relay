import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Overlay } from './Overlay';
import { type TestId } from './testId';
import styles from './Sheet.module.css';

/**
 * A large modal sheet centred over the window, on a scrim that dismisses it.
 * `size` picks its box from tokens (`settings`: Settings' nav beside its
 * page). The caller draws the close
 * button (in a header, or pinned to a corner).
 */
export function ModalSheet({
  testId,
  sheetRef,
  label,
  size,
  onDismiss,
  onKeyDown,
  children,
}: {
  testId?: TestId;
  sheetRef?: Ref<HTMLDivElement>;
  label: string;
  size: 'settings';
  onDismiss: () => void;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  children: ReactNode;
}) {
  return (
    <Overlay
      testId={testId}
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
