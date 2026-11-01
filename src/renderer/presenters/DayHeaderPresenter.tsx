import { Pressable, Text } from '../primitives';
import styles from './DayHeaderPresenter.module.css';

interface DayHeaderPresenterProps {
  label: string;
  total: string;
  today: boolean;
  /** A day off's name (its calendar event's title, else "Day off"). */
  off?: string | null;
  /** Opens this day on its own; absent when already showing one day. */
  onOpen?: () => void;
}

/** `Mon 5 ……… 6h 45m` above a day's column; a day off's name after the date. */
export function DayHeaderPresenter({
  label,
  total,
  today,
  off,
  onOpen,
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
    >
      {content}
    </Pressable>
  ) : (
    <div data-testid="day-header" className={styles.header}>
      {content}
    </div>
  );
}
