import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './CalendarEntry.module.css';

/** Where an entry sits: on a week's hours, or in a month's day. */
export type CalendarEntryPlace =
  /** px from the top of the grid; side by side among overlapping ones. */
  | { kind: 'week'; top: number; height: number; lane: number; lanes: number }
  /** Grows by `grow` (its seconds) to fill the day; one line without it. */
  | { kind: 'month'; grow?: number };

/**
 * One entry on a calendar (a worklog, a draft, an issue's day): an option
 * of the calendar's listbox, its press, double-click and menu its own; what
 * it shows is `children` (`WorklogBlockPresenter`), its bottom edge's
 * handle `resize`. Without `onMouseDown` (a draft) it shows and is never
 * selected or opened.
 */
export function CalendarEntry({
  testId,
  entryKey,
  id,
  label,
  selected,
  place,
  dragging,
  onMouseDown,
  onDoubleClick,
  onContextMenu,
  onPointerDown,
  resize,
  children,
}: {
  testId: TestId;
  /** Its `data-block-key`. */
  entryKey: string;
  id: string;
  label: string;
  selected: boolean;
  place: CalendarEntryPlace;
  /** Being dragged: drawn over the others. */
  dragging?: boolean;
  onMouseDown?: (event: MouseEvent) => void;
  onDoubleClick?: () => void;
  onContextMenu?: (event: MouseEvent) => void;
  /** A press that may become a drag (moving it to another time or day). */
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  resize?: ReactNode;
  children: ReactNode;
}) {
  const className = [
    styles.entry,
    styles[place.kind],
    place.kind === 'month' && place.grow && styles.grow,
    dragging && styles.dragging,
  ]
    .filter(Boolean)
    .join(' ');
  const style =
    place.kind === 'week'
      ? {
          top: place.top,
          height: place.height,
          left: `calc(${place.lane} / ${place.lanes} * 100%)`,
          width: `calc(100% / ${place.lanes} - var(--block-gap))`,
        }
      : place.grow
        ? { flex: `${place.grow} 1 0` }
        : undefined;
  return (
    <div
      {...testAttrs(testId)}
      data-block-key={entryKey}
      id={id}
      role={onMouseDown ? 'option' : undefined}
      aria-selected={onMouseDown ? selected : undefined}
      aria-label={label}
      className={className}
      style={style}
      onMouseDown={(event) => {
        if (!onMouseDown) return;
        event.stopPropagation();
        onMouseDown(event);
      }}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {children}
      {resize}
    </div>
  );
}
