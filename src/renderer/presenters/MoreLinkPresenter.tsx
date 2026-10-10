import { Text } from '../primitives';
import styles from './MoreLinkPresenter.module.css';

/** `+3 more` under a month day's chips; opens the day. */
export function MoreLinkPresenter({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.more}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={onOpen}
    >
      <Text variant="total">+{count} more</Text>
    </button>
  );
}
