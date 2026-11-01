import { Pressable, Text } from '../primitives';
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
    <Pressable
      testId="more-link"
      className={styles.more}
      isolate
      onClick={onOpen}
    >
      <Text testId="more-link-count" variant="total">
        +{count} more
      </Text>
    </Pressable>
  );
}
