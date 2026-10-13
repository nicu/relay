import { Dot, Text, type DotTone } from '../primitives';
import styles from './SettingsMcpStatusPresenter.module.css';

/** The MCP server's state: a dot and one line ("Listening on 127.0.0.1:47824"). */
export function SettingsMcpStatusPresenter({
  tone,
  text,
}: {
  tone: DotTone;
  text: string;
}) {
  return (
    <span className={styles.status} role="status">
      <Dot tone={tone} />
      <Text variant="detailMuted">{text}</Text>
    </span>
  );
}
