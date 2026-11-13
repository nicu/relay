import {
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { leaveCopy } from './presence';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Overlay.module.css';

/**
 * A modal layer over the window: a scrim that dismisses it on a press, and a
 * fixed panel (`role="dialog"`) above it. `level` picks the stacking and the
 * scrim: `sheet` (large sheets, the darker sheet scrim) sits under `dialog`
 * (dialogs and the palette). The composing primitive places and draws the
 * panel with `className`; focus and Esc stay with it. The scrim fades in
 * and the panel grows from a little smaller; both fade out faster once its
 * caller removes it.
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
  const scrim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const parts = [scrim.current, panel.current];
    return () => leaveCopy(parts, styles.leaving);
  }, []);
  const setPanel = (element: HTMLDivElement | null) => {
    panel.current = element;
    if (typeof panelRef === 'function') panelRef(element);
    else if (panelRef) panelRef.current = element;
  };
  return (
    <>
      <div
        {...testAttrs(testPart(testId, 'scrim'))}
        ref={scrim}
        className={`${styles.scrim} ${styles[level]}`}
        onMouseDown={onDismiss}
      />
      <div
        {...testAttrs(testId)}
        ref={setPanel}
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
