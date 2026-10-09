import { Text } from '../primitives';
import styles from './MessagePresenter.module.css';

interface MessagePresenterProps {
  title: string;
  detail?: string;
  tone?: 'quiet' | 'error';
}

/** A centred note for empty, loading and failed states. */
export function MessagePresenter({
  title,
  detail,
  tone = 'quiet',
}: MessagePresenterProps) {
  return (
    <div
      className={styles.message}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Text variant="heading">{title}</Text>
      {detail && (
        <Text variant={tone === 'error' ? 'error' : 'detailMuted'}>
          {detail}
        </Text>
      )}
    </div>
  );
}
