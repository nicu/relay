import { ListRow, Text } from '../primitives';
import styles from './LogDataLinePresenter.module.css';

/** One line of an unfolded log entry's data, as indented JSON in mono. */
export function LogDataLinePresenter({
  text,
  focused,
}: {
  text: string;
  focused: boolean;
}) {
  return (
    <ListRow focused={focused}>
      <span className={styles.line}>
        <Text variant="mono" truncate>
          {/* Its indent kept: leading spaces as no-break spaces. */}
          {text.replace(/^ +/, (spaces) => '\u00a0'.repeat(spaces.length))}
        </Text>
      </span>
    </ListRow>
  );
}
