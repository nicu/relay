import type {
  FocusEventHandler,
  KeyboardEventHandler,
  MouseEvent,
  PointerEvent,
  ReactNode,
  Ref,
} from 'react';
import { GridHeaderCell, MonthCell, Text } from '../primitives';
import styles from './MonthCalendarLayout.module.css';

export interface MonthChipSlot {
  key: string;
  id: string;
  label: string;
  selected: boolean;
  /** Grows by this (its seconds) to fill the day; the token's height when not given. */
  grow?: number;
  /** None on a draft: shown, never selected or opened. */
  onMouseDown?: (event: MouseEvent) => void;
  onDoubleClick?: () => void;
  /** Its menu (a draft's), from a right-click. */
  onContextMenu?: (event: MouseEvent) => void;
  /** A press that may become a drag (moving it to another day). */
  onPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  /** Being dragged. */
  dragging?: boolean;
  content: ReactNode;
  /** Its bottom edge's drag handle (a chip sized by its time). */
  resize?: ReactNode;
}

export interface MonthDaySlot {
  id: string;
  header: ReactNode;
  today: boolean;
  outside: boolean;
  /** A day off. */
  off?: boolean;
  /** A day not worked (a weekend). */
  rest?: boolean;
  /** The keyboard's day (an issue calendar's), ringed. */
  cursor?: boolean;
  chips: MonthChipSlot[];
  /** `+N more` when not every worklog fits. */
  more?: ReactNode;
  /** Room left empty below the chips, in their `grow` units (time not logged). */
  spare?: number;
}

interface MonthCalendarLayoutProps {
  scrollRef: Ref<HTMLDivElement>;
  /** The rows area, measured to decide how many chips fit in a day. */
  rowsRef: Ref<HTMLDivElement>;
  label: string;
  /** What `data-testid` the grid has (`month-calendar`; an issue calendar's). */
  testId?: string;
  weekdays: string[];
  /** Days in rows of seven, Monday first. */
  weeks: MonthDaySlot[][];
  activeDescendant?: string;
  onKeyDown: KeyboardEventHandler;
  onFocus: FocusEventHandler;
  onBlur: FocusEventHandler;
  onBackgroundMouseDown: () => void;
}

/** A month as weeks of seven days; rows share the height, chips stack in a day. */
export function MonthCalendarLayout({
  scrollRef,
  rowsRef,
  label,
  testId = 'month-calendar',
  weekdays,
  weeks,
  activeDescendant,
  onKeyDown,
  onFocus,
  onBlur,
  onBackgroundMouseDown,
}: MonthCalendarLayoutProps) {
  return (
    <div
      data-testid={testId}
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
      <div className={styles.weekdays}>
        {weekdays.map((weekday, index) => (
          <div key={weekday} className={styles.weekday}>
            <GridHeaderCell divider={index > 0}>
              <span className={styles.weekdayLabel}>
                <Text testId="month-weekday" variant="hourLabel">
                  {weekday}
                </Text>
              </span>
            </GridHeaderCell>
          </div>
        ))}
      </div>
      <div
        ref={rowsRef}
        className={styles.rows}
        style={{
          gridTemplateRows: `repeat(${weeks.length}, minmax(var(--month-row-min-h), 1fr))`,
        }}
      >
        {weeks.flat().map((day) => (
          <MonthCell
            testId={{ id: 'month-day', 'data-day': day.id }}
            key={day.id}
            today={day.today}
            outside={day.outside}
            off={day.off}
            rest={day.rest}
            cursor={day.cursor}
          >
            <div className={styles.header} data-calendar-day={day.id}>
              {day.header}
            </div>
            <div className={styles.chips} data-calendar-day={day.id}>
              {day.chips.map((chip) => (
                <div
                  data-testid="month-chip"
                  data-block-key={chip.key}
                  key={chip.key}
                  id={chip.id}
                  role={chip.onMouseDown ? 'option' : undefined}
                  aria-selected={chip.onMouseDown ? chip.selected : undefined}
                  aria-label={chip.label}
                  className={[
                    styles.chip,
                    chip.grow && styles.grow,
                    chip.dragging && styles.dragging,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={chip.grow ? { flex: `${chip.grow} 1 0` } : undefined}
                  onMouseDown={(event) => {
                    if (!chip.onMouseDown) return;
                    event.stopPropagation();
                    chip.onMouseDown(event);
                  }}
                  onPointerDown={chip.onPointerDown}
                  onDoubleClick={chip.onDoubleClick}
                  onContextMenu={chip.onContextMenu}
                >
                  {chip.content}
                  {chip.resize}
                </div>
              ))}
              {!!day.spare && (
                <div
                  className={styles.spare}
                  style={{ flex: `${day.spare} 1 0` }}
                  aria-hidden="true"
                />
              )}
              {day.more}
            </div>
          </MonthCell>
        ))}
      </div>
    </div>
  );
}
