import { Disclosure, Dot, ListRow, Text, type DotTone } from '../primitives';
import styles from './LogEntryRowPresenter.module.css';

/**
 * One log entry on the Logs page: its level's dot, its time in mono (so rows
 * line up), its scope in a flat list, the message, and a disclosure when it
 * carries data to unfold.
 */
export function LogEntryRowPresenter({
  tone,
  time,
  scope,
  message,
  expanded,
  selected,
  focused,
}: {
  tone: DotTone;
  /** `14:03:21.482`. */
  time: string;
  /** Shown in a flat list; grouped, the group says it. */
  scope?: string;
  message: string;
  /** Set when it has data: whether it shows. */
  expanded?: boolean;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow selected={selected} focused={focused}>
      <Dot tone={tone} />
      <Text variant="hourLabel">{time}</Text>
      {scope && <Text variant="meta">{scope}</Text>}
      <span className={styles.message}>
        <Text variant="rowTitle" truncate>
          {message}
        </Text>
      </span>
      {expanded !== undefined && <Disclosure expanded={expanded} />}
    </ListRow>
  );
}
