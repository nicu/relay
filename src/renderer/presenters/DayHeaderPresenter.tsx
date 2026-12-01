import { openMenuAt, Pressable, Text } from '../primitives';
import styles from './DayHeaderPresenter.module.css';

interface DayHeaderPresenterProps {
  label: string;
  total: string;
  today: boolean;
  /** A day off's name (its calendar event's title, else "Day off"). */
  off?: string | null;
  /** What else falls on the day (an epic's target, on its calendar). */
  note?: string;
  /** Opens this day on its own; absent when already showing one day. */
  onOpen?: () => void;
  /** Its menu (right-click, the Menu key, ⇧F10): a day off or not. */
  onMenu?: (at: { x: number; y: number }) => void;
}

/** `Mon 5 ……… 6h 45m` above a day's column; a day off's name after the date. */
export function DayHeaderPresenter({
  label,
  total,
  today,
  off,
  note,
  onOpen,
  onMenu,
}: DayHeaderPresenterProps) {
  const content = (
    <>
      <Text
        testId="day-header-label"
        variant={today ? 'dayLabelToday' : 'dayLabel'}
      >
        {label}
      </Text>
      {off && (
        <Text testId="day-header-off" variant="detailFaint" truncate>
          {off}
        </Text>
      )}
      {note && (
        <Text testId="day-header-note" variant="detailFaint" truncate>
          {note}
        </Text>
      )}
      <span className={styles.total}>
        <Text testId="day-header-total" variant="total">
          {total}
        </Text>
      </span>
    </>
  );
  return onOpen ? (
    <Pressable
      testId="day-header"
      className={styles.header}
      title={off ? `Show ${label} · ${off}` : `Show ${label}`}
      isolate
      onClick={onOpen}
      onMenu={onMenu}
    >
      {content}
    </Pressable>
  ) : (
    <div
      data-testid="day-header"
      className={styles.header}
      onContextMenu={onMenu && ((event) => openMenuAt(event, onMenu))}
    >
      {content}
    </div>
  );
}
