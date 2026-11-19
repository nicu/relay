import { Icon, ListRow, Text, type IconName } from '../primitives';
import styles from './CaptureRowPresenter.module.css';

/**
 * One capture in the Captures page's list: its kind's icon, what it was of,
 * its details (size, length, what failed), who took it, and how long ago.
 */
export function CaptureRowPresenter({
  kind,
  icon,
  title,
  detail,
  by,
  age,
  when,
  selected,
  focused,
}: {
  kind: string;
  icon: IconName;
  /** `Video · One Members Club`. */
  title: string;
  /** `0:42 · 1280×720 · 3.1 MB`. */
  detail: string;
  /** `Claude Code`; empty when it isn't known. */
  by: string;
  /** `5m`. */
  age: string;
  /** The full time, on hover. */
  when: string;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow
      testId={{ id: 'capture-row', 'data-kind': kind }}
      selected={selected}
      focused={focused}
    >
      <Icon name={icon} size="sm" />
      <span className={styles.title}>
        <Text testId="capture-row-title" variant="rowTitle" truncate>
          {title}
        </Text>
      </span>
      <Text testId="capture-row-detail" variant="meta" truncate>
        {detail}
      </Text>
      {by && (
        <Text testId="capture-row-by" variant="meta">
          {by}
        </Text>
      )}
      <span title={when}>
        <Text testId="capture-row-age" variant="age">
          {age}
        </Text>
      </span>
    </ListRow>
  );
}
