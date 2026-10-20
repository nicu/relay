import { Button, Text } from '../primitives';
import styles from './MessagePresenter.module.css';

interface MessagePresenterProps {
  title: string;
  detail?: string;
  tone?: 'quiet' | 'error';
  /** One thing to do about it, under the note. */
  action?: { label: string; shortcut?: string; onClick: () => void };
}

/** A centred note for empty, loading and failed states. */
export function MessagePresenter({
  title,
  detail,
  tone = 'quiet',
  action,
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
      {action && (
        <Button shortcut={action.shortcut} onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}
