import { Pressable, Text } from '../primitives';
import styles from './DayHeaderPresenter.module.css';

interface DayHeaderPresenterProps {
  label: string;
  total: string;
  today: boolean;
  /** Opens this day on its own; absent when already showing one day. */
  onOpen?: () => void;
}

/** `Mon 5 ……… 6h 45m` above a day's column. */
export function DayHeaderPresenter({
  label,
  total,
  today,
  onOpen,
}: DayHeaderPresenterProps) {
  const content = (
    <>
      <Text variant={today ? 'dayLabelToday' : 'dayLabel'}>{label}</Text>
      <span className={styles.total}>
        <Text variant="total">{total}</Text>
      </span>
    </>
  );
  return onOpen ? (
    <Pressable
      className={styles.header}
      title={`Show ${label}`}
      isolate
      onClick={onOpen}
    >
      {content}
    </Pressable>
  ) : (
    <div className={styles.header}>{content}</div>
  );
}
