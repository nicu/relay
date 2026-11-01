import { Dot, Text, type DotTone } from '../primitives';
import styles from './SettingsStatusPresenter.module.css';

/** A live state: a dot and one line ("Listening on 127.0.0.1:47824", "Connected"). */
export function SettingsStatusPresenter({
  tone,
  text,
}: {
  tone: DotTone;
  text: string;
}) {
  return (
    <span
      data-testid="settings-status"
      data-tone={tone}
      className={styles.status}
      role="status"
    >
      <Dot tone={tone} />
      <Text testId="settings-status-text" variant="detailMuted">
        {text}
      </Text>
    </span>
  );
}
