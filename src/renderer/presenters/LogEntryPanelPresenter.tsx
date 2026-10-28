import { Dot, Prose, ProseCodeBlock, Text, type DotTone } from '../primitives';
import styles from './LogEntryPanelPresenter.module.css';

/**
 * One log entry in the Logs page's side panel: its level, time and scope,
 * the whole message (the row cuts it), and its data as JSON.
 */
export function LogEntryPanelPresenter({
  tone,
  level,
  time,
  scope,
  message,
  data,
}: {
  tone: DotTone;
  level: string;
  /** `14:03:21.482`. */
  time: string;
  scope: string;
  message: string;
  /** Pretty-printed JSON; absent when the entry has none. */
  data?: string;
}) {
  return (
    <div className={styles.entry}>
      <span className={styles.meta}>
        <Dot tone={tone} />
        <Text variant="meta">{level}</Text>
        <Text variant="hourLabel">{time}</Text>
        <Text variant="meta">{scope}</Text>
      </span>
      <Text variant="body">{message}</Text>
      {data !== undefined && (
        <Prose>
          <ProseCodeBlock language="json">{data}</ProseCodeBlock>
        </Prose>
      )}
    </div>
  );
}
