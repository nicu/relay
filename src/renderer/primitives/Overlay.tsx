import type { KeyboardEvent, ReactNode, Ref } from 'react';
import styles from './Overlay.module.css';

/**
 * A modal layer over the window: a scrim that dismisses it on a press, and a
 * fixed panel (`role="dialog"`) above it. `level` picks the stacking and the
 * scrim: `sheet` (large sheets, the darker sheet scrim) sits under `dialog`
 * (dialogs and the palette). The composing primitive places and draws the
 * panel with `className`; focus and Esc stay with it.
 */
export function Overlay({
  level,
  label,
  className,
  panelRef,
  tabIndex,
  onKeyDown,
  onDismiss,
  children,
}: {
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
        className={`${styles.scrim} ${styles[level]}`}
        onMouseDown={onDismiss}
      />
      <div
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
