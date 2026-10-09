import { Dot, Text, type DotTone } from '../primitives';
import styles from './SyncStatusPresenter.module.css';

interface SyncStatusPresenterProps {
  tone: DotTone;
  label: string;
}

export function SyncStatusPresenter({ tone, label }: SyncStatusPresenterProps) {
  return (
    <span className={styles.status} role="status">
      <Dot tone={tone} />
      <Text variant="status">{label}</Text>
    </span>
  );
}
