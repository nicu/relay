import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Overlay.module.css';

/**
 * A modal layer over the window: a scrim that dismisses it on a press, and a
 * fixed panel (`role="dialog"`) above it. `level` picks the stacking and the
 * scrim: `sheet` (large sheets, the darker sheet scrim) sits under `dialog`
 * (dialogs and the palette). The composing primitive places and draws the
 * panel with `className`; focus and Esc stay with it.
 */
export function Overlay({
  testId,
  level,
  label,
  className,
  panelRef,
  tabIndex,
  onKeyDown,
  onDismiss,
  children,
}: {
  testId?: TestId;
  level: 'sheet' | 'dialog';
  label: string;
  className: string;
  panelRef?: Ref<HTMLDivElement>;
  tabIndex?: number;
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div
        {...testAttrs(testPart(testId, 'scrim'))}
        className={`${styles.scrim} ${styles[level]}`}
        onMouseDown={onDismiss}
      />
      <div
        {...testAttrs(testId)}
        ref={panelRef}
        className={`${styles.panel} ${styles[level]} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={tabIndex}
        onKeyDown={onKeyDown}
      >
        {children}
      </div>
    </>
  );
}
