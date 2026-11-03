import type {
  FocusEventHandler,
  KeyboardEventHandler,
  MouseEvent,
  PointerEvent,
  ReactNode,
  Ref,
} from 'react';
import { GridHeaderCell, NowLine, Text, TimeColumn } from '../primitives';
import styles from './WeekCalendarLayout.module.css';

export interface CalendarBlockSlot {
  key: string;
  id: string;
  /** px from the top of the grid. */
  top: number;
  height: number;
  /** Side-by-side position among overlapping blocks. */
  lane: number;
  lanes: number;
  label: string;
  selected: boolean;
  /** None on a draft: shown, never selected or opened. */
  onMouseDown?: (event: MouseEvent) => void;
  onDoubleClick?: () => void;
  /** Its menu (a draft's), from a right-click. */
  onContextMenu?: (event: MouseEvent) => void;
  /** A press that may become a drag (moving it). */
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  /** Being dragged: drawn over the others. */
  dragging?: boolean;
  content: ReactNode;
  /** Its bottom edge's handle (a `ResizeHandle`), over the content. */
  resize?: ReactNode;
}

export interface CalendarDaySlot {
  id: string;
  header: ReactNode;
  today: boolean;
  /** A day off. */
  off?: boolean;
  /** A day not worked (a weekend). */
  rest?: boolean;
  blocks: CalendarBlockSlot[];
  /** px from the top where the now line sits, if it is in this day. */
  nowTop?: number;
}

interface WeekCalendarLayoutProps {
  scrollRef: Ref<HTMLDivElement>;
  label: string;
  /** Hour labels down the gutter, `top` in px. */
  hours: { label: string; top: number }[];
  /** Grid height in px. */
  height: number;
  days: CalendarDaySlot[];
  activeDescendant?: string;
  onKeyDown: KeyboardEventHandler;
  onFocus: FocusEventHandler;
  onBlur: FocusEventHandler;
  /** A press anywhere but on a block (clears the selection). */
  onBackgroundMouseDown: () => void;
}

/**
 * Time grid: an hour gutter, then one column per day with a sticky header.
 * Blocks are placed absolutely by time and lane; the grid scrolls on its own
 * and takes keyboard focus as one widget.
 */
export function WeekCalendarLayout({
  scrollRef,
  label,
  hours,
  height,
  days,
  activeDescendant,
  onKeyDown,
  onFocus,
  onBlur,
  onBackgroundMouseDown,
}: WeekCalendarLayoutProps) {
  return (
    <div
      data-testid="week-calendar"
      ref={scrollRef}
      className={styles.viewport}
      role="listbox"
      aria-label={label}
      aria-multiselectable
      aria-activedescendant={activeDescendant}
      tabIndex={0}
      data-page-keys
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onMouseDown={onBackgroundMouseDown}
    >
      <div
        className={styles.grid}
        style={{
          gridTemplateColumns: `var(--time-gutter-w) repeat(${days.length}, minmax(var(--day-min-w), 1fr))`,
        }}
      >
        <div className={styles.header}>
          <GridHeaderCell />
        </div>
        {days.map((day) => (
          <div key={day.id} className={styles.header}>
            <GridHeaderCell
              testId={{ id: 'week-day-header', 'data-day': day.id }}
              divider
            >
              {day.header}
            </GridHeaderCell>
          </div>
        ))}
        <div className={styles.gutter} style={{ height }}>
          {hours.map((hour) => (
            <span
              key={hour.label}
              className={styles.hour}
              style={{ top: hour.top }}
            >
              <Text testId="week-hour" variant="hourLabel">
                {hour.label}
              </Text>
            </span>
          ))}
        </div>
        {days.map((day) => (
          <div
            key={day.id}
            className={styles.day}
            style={{ height }}
            data-calendar-day={day.id}
          >
            <TimeColumn
              testId={{ id: 'week-day', 'data-day': day.id }}
              today={day.today}
              off={day.off}
              rest={day.rest}
            >
              <div className={styles.blocks}>
                {day.blocks.map((block) => (
                  <div
                    data-testid="week-block"
                    data-block-key={block.key}
                    key={block.key}
                    id={block.id}
                    role={block.onMouseDown ? 'option' : undefined}
                    aria-selected={
                      block.onMouseDown ? block.selected : undefined
                    }
                    aria-label={block.label}
                    className={[styles.block, block.dragging && styles.dragging]
                      .filter(Boolean)
                      .join(' ')}
                    style={{
                      top: block.top,
                      height: block.height,
                      left: `calc(${block.lane} / ${block.lanes} * 100%)`,
                      width: `calc(100% / ${block.lanes} - var(--block-gap))`,
                    }}
                    onMouseDown={(event) => {
                      if (!block.onMouseDown) return;
                      event.stopPropagation();
                      block.onMouseDown(event);
                    }}
                    onPointerDown={block.onPointerDown}
                    onDoubleClick={block.onDoubleClick}
                    onContextMenu={block.onContextMenu}
                  >
                    {block.content}
                    {block.resize}
                  </div>
                ))}
                {day.nowTop !== undefined && (
                  <div className={styles.now} style={{ top: day.nowTop }}>
                    <NowLine />
                  </div>
                )}
              </div>
            </TimeColumn>
          </div>
        ))}
      </div>
    </div>
  );
}
