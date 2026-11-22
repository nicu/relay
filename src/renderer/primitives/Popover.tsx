import type { ReactNode, Ref } from 'react';
import { Floating, type FloatingAnchor } from './Floating';
import { deriveTestId, type TestId } from './testId';
import styles from './Popover.module.css';

interface PopoverProps {
  testId?: TestId;
  label: string;
  /**
   * Where it floats, in the window's top layer (`Floating`): under an
   * element or at a point, kept inside the window.
   */
  anchor: FloatingAnchor;
  /**
   * A press outside or the window losing focus; none when the caller
   * dismisses it itself (`useDismiss`).
   */
  onDismiss?: () => void;
  /** Over the body, staying put while the body scrolls (a title). */
  header?: ReactNode;
  /** A strip on the footer tone under the body (Reset · Set as default). */
  footer?: ReactNode;
  popoverRef?: Ref<HTMLDivElement>;
  /** The body without padding: its rows run edge to edge. */
  flush?: boolean;
  /** Wider than a picker (the list of changes not in Jira). */
  wide?: boolean;
  /** As wide as its content, within bounds (a short list of names). */
  fit?: boolean;
  /** No taller than a list should be (the changes and failed reads). */
  capped?: boolean;
  children: ReactNode;
}

const stay = () => undefined;

/** Floating panel on the pop surface, with a soft shadow and hairline. */
export function Popover({
  testId,
  label,
  anchor,
  onDismiss = stay,
  header,
  footer,
  popoverRef,
  flush,
  wide,
  fit,
  capped,
  children,
}: PopoverProps) {
  return (
    <Floating
      testId={testId ?? deriveTestId('popover', label)}
      anchor={anchor}
      label={label}
      panelRef={popoverRef}
      className={[
        styles.popover,
        wide && styles.wide,
        fit && styles.fit,
        capped && styles.capped,
      ]
        .filter(Boolean)
        .join(' ')}
      onDismiss={onDismiss}
    >
      {header && <div className={styles.header}>{header}</div>}
      <div className={flush ? styles.flush : styles.body}>{children}</div>
      {footer && <div className={styles.footer}>{footer}</div>}
    </Floating>
  );
}
