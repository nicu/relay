import type { KeyboardEvent, PointerEvent } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './ResizeHandle.module.css';

interface ResizeHandleProps {
  testId?: TestId;
  label: string;
  /** `vertical`: on a side edge, dragged sideways; `horizontal`: on a top edge. */
  orientation?: 'vertical' | 'horizontal';
  /** `end`: inside the region's bottom edge (a calendar block's), not across its top. */
  edge?: 'start' | 'end';
  /** Current size and its bounds, in px, for assistive tech. */
  value: number;
  min: number;
  max: number;
  /** Being dragged: keeps the line drawn while the pointer wanders. */
  active?: boolean;
  /** Shows a grip at rest (an edge nothing else marks), with a wider hit. */
  visible?: boolean;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  /** Without it the handle is pointer-only and takes no focus. */
  onKeyDown?: (event: KeyboardEvent<HTMLDivElement>) => void;
  onDoubleClick?: () => void;
}

/**
 * A drag edge between two regions: a hit area that shows a line on hover;
 * `visible`, a grip at rest too.
 */
export function ResizeHandle({
  testId,
  label,
  orientation = 'vertical',
  edge = 'start',
  value,
  min,
  max,
  active = false,
  visible = false,
  onPointerDown,
  onKeyDown,
  onDoubleClick,
}: ResizeHandleProps) {
  return (
    <div
      {...testAttrs(testId, 'resize-handle', label)}
      className={[
        styles.handle,
        styles[orientation],
        edge === 'end' && styles.end,
        active && styles.active,
        visible && styles.visible,
      ]
        .filter(Boolean)
        .join(' ')}
      // Being dragged: what it sizes follows the pointer, unanimated.
      data-active={active || undefined}
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={onKeyDown ? 0 : undefined}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
    />
  );
}
